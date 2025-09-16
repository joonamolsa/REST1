const express = require("express");
const fs = require("fs").promises;
const path = require("path");

const app = express();
app.use(express.json());

// Salli CORS (nopea tapa)
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Origin, Accept, Content-Type");
  next();
});

const DICT_FILE = path.join(__dirname, "sanakirja.txt");

// Ladataan sanakirja muistiin käynnistyksessä
// Tallennetaan Map: fin -> eng
let dict = new Map();

async function loadDictionary() {
  try {
    const txt = await fs.readFile(DICT_FILE, "utf8");
    dict = new Map();
    txt
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .forEach((line) => {
        // pilkotaan ensimmäiseen whitespaceen
        const [fin, ...rest] = line.split(/\s+/);
        const eng = rest.join(" ");
        if (fin && eng) dict.set(fin, eng);
      });
    console.log(`Sanakirja ladattu: ${dict.size} merkintää`);
  } catch (err) {
    if (err.code === "ENOENT") {
      // Jos tiedostoa ei ole – luodaan tyhjä
      await fs.writeFile(DICT_FILE, "");
      dict = new Map();
      console.log("Sanakirja ei löytynyt, luotiin tyhjät tiedostot.");
    } else {
      console.error("Sanakirjan lataaminen epäonnistui:", err);
      throw err;
    }
  }
}

// GET /words – kaikki parit listana
app.get("/words", async (_req, res) => {
  try {
    await loadDictionary();
    const all = Array.from(dict, ([fin, eng]) => ({ fin, eng }));
    res.json(all);
  } catch (err) {
    res.status(500).json({ virhe: "Sanakirjan lukeminen epäonnistui" });
  }
});

// GET /translate?fin=auto – hae yksi
app.get("/translate", async (req, res) => {
  const fin = (req.query.fin || "").trim();
  if (!fin) return res.status(400).json({ virhe: "'fin' vastine vaaditaan" });

  try {
    if (!dict.size) await loadDictionary();

    const eng = dict.get(fin);
    if (!eng) return res.status(404).json({ virhe: "Ei löytynyt" });

    res.json({ fin, eng });
  } catch (err) {
    res.status(500).json({ virhe: "Haku epäonnistui" });
  }
});

// POST /words – lisää uusi rivi. Kutsun body { "fin": "sana", "eng": "word" }
app.post("/words", async (req, res) => {
  const fin = (req.body.fin || "").trim();
  const eng = (req.body.eng || "").trim();

  if (!fin || !eng) {
    return res.status(400).json({ virhe: "Sana 'fin' ja 'eng' vaaditaan" });
  }
  // Ei sallita välilyöntiä suomen sanassa (rivin parsinta perustuu whitespaceen)
  if (/\s/.test(fin)) {
    return res.status(400).json({ virhe: "Sanassa ei saa olla välilyöntejä" });
  }

  try {
    if (!dict.size) await loadDictionary();

    if (dict.has(fin)) {
      return res.status(409).json({
        virhe: "Sanakirja sisältää jo tämän sanan",
        fin,
        eng: dict.get(fin),
      });
    }

    // lisätään tiedostoon uusi rivi
    const line = `${fin} ${eng}\n`;
    await fs.appendFile(DICT_FILE, line, "utf8");

    // päivitys muistiin
    dict.set(fin, eng);

    res.status(201).json({ viesti: "Lisätty", fin, eng });
  } catch (err) {
    console.error(err);
    res.status(500).json({ virhe: "Kirjoittaminen epäonnistui" });
  }
});

// server käynnistys
const PORT = process.env.PORT || 3000;
loadDictionary()
  .then(() =>
    app.listen(PORT, () => console.log(`Server kuuntelee portissa ${PORT}`))
  )
  .catch((err) => {
    console.error("Käynnistys epäonnistui:", err);
    process.exit(1);
  });
