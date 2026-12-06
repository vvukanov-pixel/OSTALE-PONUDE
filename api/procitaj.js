// Čita ponudu dobavljača preko Vercel AI Gatewaya i vraća stavke kao JSON.
const KLJUC = 'o_5WjWPaNRdALAkV45Ibg6dPLj';
const MODEL = 'google/gemini-2.5-flash';
const UPUTA = `Ti si asistent koji iz ponude dobavljača (građevinska stolarija, vrata, prozori, ograde, rolete, okov i slično) izvlači stavke za izradu nove ponude krajnjem kupcu.
Dobit ćeš tekst ponude po redovima (stupci su odvojeni znakom |) i slike stranica. Vrati ISKLJUČIVO JSON objekt, bez ikakvog drugog teksta, u ovom obliku:
{
 "dobavljac": "naziv firme koja je izdala ponudu",
 "broj": "broj ponude kako piše",
 "datum": "datum ponude",
 "predmet": "kratki opis što se nudi, 2-6 riječi, na hrvatskom (npr. 'Staklene ograde francuskih balkona')",
 "stavke": [
  {"poz": "oznaka pozicije ako postoji, inače redni broj",
   "naziv": "kratki naziv proizvoda/usluge (prvi red opisa)",
   "opis": ["ostali redovi opisa, svaki kao poseban element: izvedba, boja, staklo, okov, dodaci..."],
   "sirina": "širina ako je navedena (samo broj, u mm ili kako piše)",
   "visina": "visina ako je navedena",
   "jedinica": "kom, m, m2, kpl...",
   "kolicina": broj,
   "cijena": jedinična cijena bez PDV-a kao broj (nakon rabata/popusta te stavke ako ga stavka ima),
   "ukupno": ukupni iznos stavke bez PDV-a kao broj,
   "vrsta": "proizvod" | "usluga" | "transport"}
 ],
 "popust_ukupni_posto": postotak popusta/rabata koji se primjenjuje na cijelu ponudu na dnu (0 ako ga nema),
 "ukupno_bez_pdv": konačni ukupni iznos ponude bez PDV-a kao broj (nakon ukupnog popusta),
 "cijene_s_pdv": true ako su cijene stavki u ponudi iskazane S PDV-om, inače false,
 "napomene": ["tehničke napomene o proizvodu korisne kupcu (staklo, površinska obrada, boja...) – NE komercijalni uvjeti, NE pravne napomene"],
 "uvjeti": {"rok": "rok isporuke dobavljača", "placanje": "način plaćanja dobavljaču", "opcija": "valjanost ponude"}
}
Pravila:
- Brojeve vrati kao JSON brojeve s točkom za decimale (1.234,56 → 1234.56).
- Ne izmišljaj stavke. Uključi sve stavke koje imaju cijenu, i usluge i transport.
- Zbrojni redovi (ukupno, PDV, sveukupno, međuzbroj) NISU stavke.
- U naziv i opis ne stavljaj naziv, adresu, telefon ni ostale podatke dobavljača.
- Ako je ponuda na stranom jeziku (npr. slovenski, njemački, talijanski), prevedi nazive, opise i napomene na hrvatski; šifre artikala ostavi kako jesu.
- popust_ukupni_posto je samo popust koji je stvarno uračunat u ukupni iznos ponude. Uvjetne popuste (npr. za plaćanje unaprijed) NE računaj – njih navedi u uvjeti.placanje.
- Ako neki podatak ne postoji, stavi prazan string ili 0.`;

module.exports = async (req, res) => {
  if (req.method === 'GET' && req.query && req.query.test === '1' && req.query.k === KLJUC) {
    // provjera veze s AI-em
    const tk = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY;
    if (!tk) return res.status(500).json({ ok: false, error: 'nema tokena' });
    const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', { method: 'POST', headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: req.query.m || MODEL, max_tokens: 20, messages: [{ role: 'user', content: 'Odgovori samo: OK' }] }) });
    const j = await r.json().catch(() => ({}));
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status, odgovor: j.choices ? j.choices[0].message.content : j.error });
  }
  let body = req.body;
  if (req.method === 'GET' && req.query && req.query.test === '2' && req.query.k === KLJUC) {
    body = { tekst: 'Ponuda 159/2026 | U Samoboru 25.09.2026\nPOZ. | OPIS | ŠIR. | VIS. | KOM | CIJENA | UKUPNO\npoz.1 | NPF-1200-SET-NA PROFIL ZA FRANCUSKI BALKON h=1200 mm\nstaklo ESG-VSG CLEARVISION 8.8.1\n1030 | 1000 | 1,00 | 294,25 | 294,25\npoz.2 | Transportni trošak Samobor-Dubrovnik | 1,00 | 650,00 | 650,00\nUKUPNO : | 944,25\nPDV 25% : | 236,06\n* Način plaćanja: 70% predujam' };
  } else if (req.method !== 'POST') return res.status(405).json({ error: 'Samo POST' });
  else if (req.headers['x-kljuc'] !== KLJUC) return res.status(403).json({ error: 'Nema pristupa' });
  const token = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY;
  if (!token) return res.status(500).json({ error: 'AI nije povezan (nema tokena)' });
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const tekst = String((body && body.tekst) || '').slice(0, 60000);
  const slike = Array.isArray(body && body.slike) ? body.slike.slice(0, 5) : [];
  if (!tekst && !slike.length) return res.status(400).json({ error: 'Prazna ponuda' });
  const content = [{ type: 'text', text: UPUTA + '\n\nTEKST PONUDE:\n' + (tekst || '(nema teksta – ponuda je skenirana, čitaj sa slika)') }];
  slike.forEach(u => { if (/^data:image\/(jpeg|png);base64,/.test(u)) content.push({ type: 'image_url', image_url: { url: u } }); });
  try {
    const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 16000, temperature: 0, messages: [{ role: 'user', content }] })
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error && j.error.type === 'customer_verification_required') return res.status(502).json({ error: 'AI čitanje još nije uključeno – na Vercelu (AI Gateway) treba dodati karticu' });
      return res.status(502).json({ error: (j.error && (j.error.message || j.error)) || ('AI greška ' + r.status) });
    }
    const t = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b < a) return res.status(502).json({ error: 'AI nije vratio podatke' });
    return res.status(200).json(JSON.parse(t.slice(a, b + 1)));
  } catch (e) {
    return res.status(500).json({ error: 'Greška: ' + e.message });
  }
};
