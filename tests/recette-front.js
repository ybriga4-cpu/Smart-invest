/* Recette automatisée du front (diagnostic + prestations).
 * Prérequis : npm i --no-save jsdom ; serveur statique : python3 -m http.server 8099 (depuis la racine du dépôt).
 * Lancer : node tests/recette-front.js
 */
const { JSDOM, VirtualConsole } = require('jsdom');
const BASE='http://localhost:8099/';
async function open(path, pre){
  const vc=new VirtualConsole(); const errs=[];
  vc.on('jsdomError',e=>{ if(!/Could not load link/.test(e.message)) errs.push(e.message); }); vc.on('error',e=>errs.push(String(e)));
  const dom=await JSDOM.fromURL(BASE+path,{runScripts:'dangerously',resources:'usable',pretendToBeVisual:true,virtualConsole:vc,
    beforeParse(w){ w.fetch=(u,o)=>fetch(new URL(u,BASE),o); w.HTMLElement.prototype.scrollIntoView=function(){}; if(pre) pre(w); }});
  await new Promise(r=>setTimeout(r,700)); return {dom,errs};
}
const click=(w,sel,i)=>{ w.document.querySelectorAll(sel)[i].click(); };
(async()=>{
  const cases=[
    ['m1=1', 1,4,1,[1,2,2,2,2,2], 'eligibilite'],
    ['m1=3,m3=1', 0,0,0,[3,3,1,2,3,3], 'faisabilite'],
    ['m1=3,m3=2,m2=2', 2,5,2,[3,2,2,3,3,3], 'dossier'],
    ['tout validé', 3,8,4,[3,3,3,3,3,3], 'pilotage'],
  ];
  let ok=true;
  for(const [name,p,s,m,mat,exp] of cases){
    const {dom,errs}=await open('diagnostic.html'); const w=dom.window;
    click(w,'#qOpts .opt',p); await new Promise(r=>setTimeout(r,20));
    click(w,'#qOpts .opt',s); click(w,'#qOpts .opt',m);
    for(const v of mat){ click(w,'#qOpts .opt',v-1); }
    await new Promise(r=>setTimeout(r,50));
    const d=JSON.parse(w.sessionStorage.getItem('si_diag')||'null');
    const pass=d&&d.pack_recommande===exp&&!errs.length; ok=ok&&pass;
    console.log(pass?'OK ':'KO ',name,'→',d&&d.pack_recommande,'score',d&&d.score,'étape',d&&d.etape_label, errs.length?errs:'');
    w.close();
  }
  const diag={score:42,etape:'explorer',etape_label:'Explorer',pack_recommande:'faisabilite',profil:'mre',secteur:'agro',montant:'2 à 10 M MAD',reponses:{m1:3,m2:2,m3:1,m4:2,m5:2,m6:2}};
  const {dom,errs}=await open('prestations.html',w=>{ w.sessionStorage.setItem('si_diag',JSON.stringify(diag)); });
  const w=dom.window,D=w.document; let sent=null;
  w.fetch=(u,o)=>{ if(String(u).includes('/api/contact')){ sent=JSON.parse(o.body); return Promise.resolve({ok:true,status:200,json:()=>Promise.resolve({ok:true,reference:'SI-2026-00001'})}); } return fetch(new URL(u,BASE),o); };
  console.log('préremplie:',D.getElementById('pack').value,D.getElementById('profil').value,D.getElementById('secteur').value,D.getElementById('montant').value,'| bannière:',!D.getElementById('diagBanner').hidden);
  D.getElementById('nom').value='Test Recette'; D.getElementById('email').value='test@example.com'; D.getElementById('message').value='Projet de conserverie à Agadir'; D.getElementById('consentement').checked=true;
  D.getElementById('packForm').dispatchEvent(new w.Event('submit',{cancelable:true,bubbles:true})); await new Promise(r=>setTimeout(r,200));
  console.log('requête:',sent&&{pack:sent.pack,source:sent.source,secteur:sent.secteur,montant:sent.montant,diag_score:sent.diagnostic&&sent.diagnostic.score});
  console.log('statut:',D.getElementById('status').textContent);
  ok=ok&&sent&&sent.pack==='faisabilite'&&sent.source==='diagnostic'&&sent.diagnostic.score===42&&!errs.length;
  console.log(ok?'\nTOUS LES TESTS PASSENT':'\nÉCHEC'); process.exit(ok?0:1);
})();
