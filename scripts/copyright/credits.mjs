// Presentation only. Never pass these fields to the rights gate as evidence.
export const escape = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function artisticCredit({brand,artist,instagram}){
  if(![brand,artist].every(s=>typeof s==='string' && s.trim() && s.length<=64 && !/[\p{C}]/u.test(s))
    || typeof instagram!=='string' || !/^@[A-Za-z0-9_][A-Za-z0-9_.]{0,29}$/.test(instagram))
    throw Error('Invalid credit');
  const profile='https://www.instagram.com/'+instagram.slice(1)+'/';
  const prefix='© '+brand+' · ';
  return {
    artist,profile,text:prefix+instagram,
    html:escape(prefix)+'<a href="'+profile+'" target="_blank" rel="noopener noreferrer nofollow">'+escape(instagram)+'</a>'
  };
}

export function webDraft(asset,caption=''){
  const credit=artisticCredit(asset);
  return '<figcaption>'+escape(caption)+'<span class="credit">'+credit.html+'</span></figcaption>';
}

export function copyrightCard(asset){
  const credit=artisticCredit(asset);
  return `<article><h2>${escape(asset.name)}</h2><p>${credit.html}</p>
    <dl><dt>Autor artístico</dt><dd>${escape(credit.artist)}</dd>
    <dt>Titularidad legal</dt><dd>Sin verificar</dd>
    <dt>Uso comercial</dt><dd>Sin autorización acreditada</dd>
    <dt>Revisión editorial</dt><dd>Pendiente</dd></dl>
    <details><summary>SHA-256</summary>${escape(asset.sha256)}</details></article>`;
}
