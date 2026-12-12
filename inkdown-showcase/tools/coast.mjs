// The illustration in the sample document. All coordinates are in print space.
export function coastline() {
  let seed = 98;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(random()*a.length)];
  const many = (n, f) => Array.from({length:n},(_,i) => f(i)).join('');
  const spray = many(750, () => {
    const x=Math.round(random()*1600), y=Math.round(random()*137+298), d=y-295;
    const w=Math.round(1+random()**2*(9+d*.51));
    const reflection = Math.abs(x-623) < random()*(85+d*1.5);
    const color = reflection ? pick(['#ffefac','#ffe679','#fffddd','#ffb027']) :
      pick(['#192d8e','#194eb5','#fcffe4','#95e4f6','#8fd2eb','#158cdb']);
    return '<path d="M'+x+' '+y+'l'+w+' -1.5 -4 '+(d/95+1.8).toFixed(1)+'Z" fill="'+color+'"/>';
  });
  const pines = many(92, i=>{
    const x=1020+i*7, y=270+Math.sin(i*.32)*6-(x-1020)*.093+random()*11;
    const h=19+random()**2*34;
    return '<path d="M'+x+' '+y+'l10 -'+h+' 3 '+Math.round(h*.66)+' 6 5 7 16Z" fill="'+pick(['#102352','#113574','#1e4381','#071a4c'])+'"/>';
  });
  const clouds = many(25,()=> {
    const x=random()*1600, y=45+random()*195;
    return '<path fill="#ffeec9" d="M'+x+' '+y+'l'+(22+random()*120)+' -4 -9 3z"/>';
  });
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 436" width="1600" height="436">'+
  '<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#528bea"/><stop offset=".58" stop-color="#90cff3"/><stop offset="1" stop-color="#fee6b6"/></linearGradient>'+
  '<linearGradient id="ocean" x2="0" y2="1"><stop stop-color="#248eca"/><stop offset="1" stop-color="#1241a8"/></linearGradient>'+
  '<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".58" numOctaves="3" stitchTiles="stitch"/></filter>'+
  '<path id="g" d="M0 0Q14 -1 26 9Q35 -10 56 -12Q35 -5 29 16L24 16Q14 6 0 0" fill="#0c235a"/></defs>'+
  '<path d="M0 0H1600V440H0Z" fill="url(#sky)"/><circle cx="626" cy="193" r="131" fill="#ffd13a"/>'+
  '<path fill="#fff5d1" d="M0 135Q78 137 111 108Q144 82 189 91Q235 66 289 86Q314 88 350 119L576 124L376 132L392 137L277 140L310 146L0 154ZM754 102L933 94Q1004 54 1052 74Q1089 48 1168 60Q1249 18 1357 32Q1452 12 1566 20L1600 56L1397 75L1450 78L1181 93Z"/>'+
  '<path fill="#fefbde" d="M1085 131L1380 118L1280 130L1354 135L1160 135ZM355 200Q417 187 502 190L881 173L705 198L713 201L441 208Z"/>'+clouds+
  '<path fill="#77a1d5" d="M0 240L114 206L189 221L264 204L378 233L441 218L555 256L568 249L633 266L819 238L894 227L1006 240L1395 166L1600 211V312H0Z"/>'+
  '<path fill="#376abd" d="M0 155L68 163L168 201L246 215L283 236L335 244L397 274L439 284L515 298H0ZM574 291L697 266L716 271L791 249L833 247L948 225L1052 231L1136 204L1228 196L1450 142L1600 104V309H574Z"/>'+
  '<path fill="#154a9e" d="M1600 193L1532 156L1471 168L1431 147L1384 175L1364 193L1309 187L1213 236L1092 241L984 269L919 273L790 296H1600Z"/>'+
  '<path fill="#16397c" d="M0 216L126 232L143 254L214 262L252 270L262 285L324 288L347 295L0 316Z"/>'+
  '<path fill="url(#ocean)" d="M0 294H1600V436H0Z"/><path fill="#ffe782" d="M412 294H812L772 297L866 298L567 301L462 299L522 297H412Z"/>'+spray+
  '<path fill="#fefcee" d="M492 331L503 288L503 331ZM508 305L523 331H508Z"/><path fill="#0f2056" d="M486 333H530L521 339H490Z"/>'+
  '<path fill="#f6ead1" d="M1228 263L1244 100H1284L1304 275Z"/><path fill="#b4c9dc" d="M1270 101L1285 106L1303 263L1288 267Z"/>'+
  '<path fill="#f54f2d" d="M1246 78H1286V107H1246ZM1239 145H1290L1294 174H1237Z"/>'+
  '<path fill="#10234b" d="M1232 80L1264 55L1298 80ZM1232 104H1298L1289 119H1240ZM1262 44H1267V61H1262ZM1251 80H1280V103H1251ZM1252 192H1262V208H1252ZM1257 124H1266V137H1257Z"/>'+
  '<path fill="#ffdc72" d="M1257 83H1275V101H1257Z"/><path fill="none" stroke="#10234b" stroke-width="3" d="M1233 105V94H1297V105M1238 96V103M1291 96V103"/>'+
  '<path fill="#ff5a2e" d="M1292 201L1314 178H1375L1399 204ZM1112 236L1134 212H1186L1208 236Z"/>'+
  '<path fill="#fff2d0" d="M1300 201H1392V244H1300ZM1121 236H1202V263H1121Z"/><path fill="#10285c" d="M1310 212H1326V237H1310ZM1340 211H1350V222H1340ZM1166 243H1177V258H1166Z"/>'+
  '<path fill="#245a9d" d="M1600 224L1400 232L1300 238L1193 251L1089 276L1063 317L984 326L967 342L949 353H1600Z"/>'+
  '<path fill="#112152" d="M1600 163L1553 192L1503 191L1468 203L1408 201L1357 232L1299 237L1187 263L1146 290L1117 297L1093 335L1062 340L1003 367L973 372L932 405L816 437H1600Z"/>'+
  '<path fill="#ffd077" d="M1380 215L1208 249L1148 266L1103 280L1090 295L1165 282L1193 267L1241 261L1207 275L1282 267L1312 249L1385 236Z"/>'+
  '<path fill="#fc7b4d" d="M1142 272L1114 293L1092 315L1086 308L1052 336L1072 301L1061 300L1112 278ZM1228 271L1151 301L1158 286ZM1376 218L1336 248L1310 255L1321 241Z"/>'+
  '<path fill="#061637" d="M1600 178L1484 200L1436 238L1377 236L1328 278L1277 290L1251 321L1164 318L1105 375L1066 384L993 435H1600Z"/>'+
  '<path fill="#123683" d="M1289 274L1216 324L1178 341L1188 325L1147 348L1174 314L1231 299ZM1276 365L1307 309L1358 282Z"/>'+
  '<g transform="translate(405 -281) scale(1 1.85)">'+pines+'</g>'+
  '<path fill="#0c204b" d="M0 347L51 362L108 352L150 373L213 375L259 402L296 409L338 438H0Z"/>'+
  '<path fill="#fff3d0" d="M800 422L882 396L948 391L913 399L977 395L917 407L856 407L825 424ZM898 353L1046 340L1005 353L965 351L971 355Z"/>'+
  '<use href="#g" transform="translate(339 76) rotate(6) scale(.86)"/><use href="#g" transform="translate(418 57) rotate(-11) scale(.55)"/><use href="#g" transform="translate(407 104) rotate(-5) scale(.41)"/><use href="#g" transform="translate(845 136) rotate(1) scale(.55)"/>'+
  '<path fill="#ccddef" opacity=".19" filter="url(#grain)" style="mix-blend-mode:overlay" d="M0 0H1600V436H0Z"/></svg>';
}
