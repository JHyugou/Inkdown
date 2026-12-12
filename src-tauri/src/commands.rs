use base64::prelude::*;
use serde::Deserialize;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

/// Read a text file (e.g. a markdown document) and return its contents.
#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("无法读取 {path}（{e}）"))
}

// A failed write must never truncate the user's document. Use a sibling
// temporary file so the final rename stays on the same filesystem.
fn replace_text(path: &Path, text: &str, expected: Option<&str>) -> io::Result<bool> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let dest = if path.is_symlink() {
        path.canonicalize()?
    } else {
        path.to_owned()
    };
    let name = format!(
        ".inkdown-{}-{}.tmp",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    );
    let temp = dest.with_file_name(name);
    let mut file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&temp)?;
    let result = (|| {
        if let Ok(meta) = dest.metadata() {
            if meta.permissions().readonly() {
                return Err(io::Error::new(io::ErrorKind::PermissionDenied, "文件为只读"));
            }
            file.set_permissions(meta.permissions())?;
        }
        file.write_all(text.as_bytes())?;
        file.sync_all()?;
        drop(file);
        if let Some(original) = expected {
            match fs::read(&dest) {
                Ok(bytes) if bytes == original.as_bytes() => {}
                Ok(_) => return Ok(false),
                Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(false),
                Err(e) => return Err(e),
            }
        }
        fs::rename(&temp, &dest)?;
        Ok(true)
    })();
    if !matches!(result, Ok(true)) {
        let _ = fs::remove_file(&temp);
    }
    result
}

/// A false result signals that the on-disk version changed or was deleted.
#[tauri::command]
pub fn write_text_file(
    path: String,
    content: String,
    expected: Option<String>,
) -> Result<bool, String> {
    replace_text(Path::new(&path), &content, expected.as_deref())
        .map_err(|e| format!("无法写入 {path}（{e}）"))
}

/// Path of a file handed to the app on the command line, e.g. when the app is
/// the registered handler for `.md` files. `None` on a plain launch.
#[tauri::command]
pub fn startup_file() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|arg| Path::new(arg).is_file())
        .and_then(|arg| std::path::absolute(arg).ok())
        .map(|path| path.to_string_lossy().into_owned())
}

/// Files explicitly dropped onto the app have an absolute path. Markdown
/// references can only resolve inside the document directory, even via links.
#[tauri::command]
pub fn read_image(path: String, document: Option<String>) -> Result<String, String> {
    let mut image = PathBuf::from(path);
    if let Some(doc) = document {
        if !image
            .components()
            .all(|part| matches!(part, Component::Normal(_) | Component::CurDir))
        {
            return Err("图片需位于文档目录内".into());
        }
        let root = Path::new(&doc)
            .parent()
            .ok_or("文档路径无效")?
            .canonicalize()
            .map_err(|e| e.to_string())?;
        image = root.join(image).canonicalize().map_err(|e| e.to_string())?;
        if !image.starts_with(root) {
            return Err("图片需位于文档目录内".into());
        }
    }
    let ext = image
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "jpeg",
        "png" | "webp" | "gif" | "bmp" | "avif" => &ext,
        "svg" => "svg+xml",
        _ => return Err("不支持的图片格式".into()),
    };
    let bytes = fs::read(image).map_err(|e| e.to_string())?;
    Ok(format!("data:image/{mime};base64,{}", BASE64_STANDARD.encode(bytes)))
}

/// Page setup for the silent PDF export.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PdfOptions {
    /// "a4" or "letter".
    pub paper: String,
    pub landscape: bool,
    /// "narrow", "normal" or "wide".
    pub margin: String,
}

/// Render the current page to a PDF file without showing any print dialog.
///
/// The frontend puts the window into its print layout (chrome hidden, light
/// scheme) before calling this, so the WebView only has the document to print.
#[cfg(target_os = "windows")]
#[tauri::command]
pub async fn export_pdf(
    window: tauri::WebviewWindow,
    path: String,
    options: PdfOptions,
) -> Result<(), String> {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE, COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
        ICoreWebView2Environment6, ICoreWebView2PrintSettings, ICoreWebView2_7,
    };
    use webview2_com::PrintToPdfCompletedHandler;
    use windows::core::{HSTRING, Interface};

    let (width, height) = if options.paper == "letter" {
        (8.5, 11.0)
    } else {
        (8.27, 11.69)
    };
    let margin = match options.margin.as_str() {
        "narrow" => 0.4,
        "wide" => 1.0,
        _ => 0.7,
    };
    let orientation = if options.landscape {
        COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
    } else {
        COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
    };

    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();
    let tx = std::sync::Arc::new(std::sync::Mutex::new(tx));

    window
        .with_webview(move |webview| {
            let started = (|| -> Result<(), String> {
                let view = unsafe { webview.controller().CoreWebView2() }.map_err(|e| e.to_string())?;
                let core: ICoreWebView2_7 = view.cast().map_err(|e| e.to_string())?;
                let environment: ICoreWebView2Environment6 =
                    webview.environment().cast().map_err(|e| e.to_string())?;
                let settings: ICoreWebView2PrintSettings =
                    unsafe { environment.CreatePrintSettings() }.map_err(|e| e.to_string())?;

                unsafe {
                    settings.SetOrientation(orientation).map_err(|e| e.to_string())?;
                    settings.SetPageWidth(width).map_err(|e| e.to_string())?;
                    settings.SetPageHeight(height).map_err(|e| e.to_string())?;
                    settings.SetMarginTop(margin).map_err(|e| e.to_string())?;
                    settings.SetMarginBottom(margin).map_err(|e| e.to_string())?;
                    settings.SetMarginLeft(margin).map_err(|e| e.to_string())?;
                    settings.SetMarginRight(margin).map_err(|e| e.to_string())?;
                    settings.SetScaleFactor(1.0).map_err(|e| e.to_string())?;
                    settings.SetShouldPrintBackgrounds(true).map_err(|e| e.to_string())?;
                    settings.SetShouldPrintHeaderAndFooter(false).map_err(|e| e.to_string())?;
                }

                let tx = tx.clone();
                let handler = PrintToPdfCompletedHandler::create(Box::new(move |result, success| {
                    let outcome = match result {
                        Ok(()) if success => Ok(()),
                        Ok(()) => Err("WebView2 未能写入 PDF 文件".to_string()),
                        Err(error) => Err(error.to_string()),
                    };
                    if let Ok(tx) = tx.lock() {
                        let _ = tx.send(outcome);
                    }
                    Ok(())
                }));

                unsafe { core.PrintToPdf(&HSTRING::from(path.as_str()), &settings, &handler) }
                    .map_err(|e| e.to_string())
            })();

            if let Err(error) = started {
                if let Ok(tx) = tx.lock() {
                    let _ = tx.send(Err(error));
                }
            }
        })
        .map_err(|e| e.to_string())?;

    tauri::async_runtime::spawn_blocking(move || rx.recv())
        .await
        .map_err(|e| e.to_string())?
        .map_err(|_| "PDF 导出被中断".to_string())?
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub async fn export_pdf(
    _window: tauri::WebviewWindow,
    _path: String,
    _options: PdfOptions,
) -> Result<(), String> {
    Err("静默导出 PDF 目前仅在 Windows 上可用".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_guard_disk_changes_and_missing_files() {
        let dir = std::env::temp_dir().join(format!("inkdown-save-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let path = dir.join("草稿.md");
        let original = "\u{feff}# 你好\r\n";
        assert!(replace_text(&path, original, None).unwrap());
        assert_eq!(fs::read_to_string(&path).unwrap(), original);
        assert!(!replace_text(&path, "wrong", Some("old")).unwrap());
        assert_eq!(fs::read_to_string(&path).unwrap(), original);
        assert!(replace_text(&path, "new", Some(original)).unwrap());
        assert_eq!(fs::read_to_string(&path).unwrap(), "new");
        fs::remove_file(&path).unwrap();
        assert!(!replace_text(&path, "missing", Some("new")).unwrap());
        assert!(!path.exists());
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 0);
        fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn local_image_is_resolved_only_inside_document_directory() {
        let dir = std::env::temp_dir().join(format!("inkdown-image-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let doc = dir.join("note.md").to_string_lossy().into_owned();
        let file = dir.join("插图.png");
        fs::write(&file, b"image").unwrap();
        assert_eq!(
            read_image("插图.png".into(), Some(doc.clone())).unwrap(),
            "data:image/png;base64,aW1hZ2U="
        );
        assert!(read_image("../outside.png".into(), Some(doc.clone())).is_err());
        let abs = file.to_string_lossy().into_owned();
        assert!(read_image(abs, Some(doc.clone())).is_err());
        assert!(read_image("note.md".into(), Some(doc)).is_err());
        fs::remove_file(file).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
