import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { OBJECT_DATA } from "./objects.data.ts";
import { DEFAULT_OBJECT, objectFor, objectOf, searchObjects } from "./objects.ts";
import { NOT_THESE, NOT_THESE_AS_WRITTEN, WORDS } from "./objects.words.ts";

/** What people type, and the picture it should get. English, German, Spanish; tidy, lazy and misspelt. */
const EXPECTED: Record<string, string[]> = {
  // ---- English ----
  pizza: ["Pizza", "pizza night", "2 pizzas", "piz", "pizz", "piza", "Pizzza", "pizaa", "Dominos", "Pizza Hut"],
  "fork-and-knife-with-plate": ["Dinner", "dinner at Luigi's", "Lunch", "lunhc", "Restaurant", "restuarant", "resturant", "restaraunt", "Uber Eats", "takeaway", "Food", "Deliveroo", "dinne", "Business lunch"],
  "hot-beverage": ["Coffee", "cofee", "coffe", "coffee and cake", "Starbucks", "flat white", "2 coffees", "Cappuccino", "capuccino", "cappucino", "Espresso"],
  "shopping-cart": ["Groceries", "groceries Lidl", "grocery shopping", "Supermarket", "supermaket", "Tesco", "weekly shop", "Aldi", "Whole Foods", "superm"],
  taxi: ["Taxi", "taxi home", "Uber", "uber to airport", "Bolt", "cab", "Lyft", "taxis", "Free Now", "Cabify"],
  "fuel-pump": ["Fuel", "Petrol", "gas", "Gas station", "Shell", "petrol for the trip", "Diesel", "petorl"],
  house: ["Rent", "rent November", "Airbnb", "airbnb Lisbon", "Airbnn", "Deposit", "apartment", "Holiday home", "apartmnet"],
  hotel: ["Hotel", "hotel 2 nights", "Hostel", "Booking.com", "hotle", "hotell", "Holiday Inn", "City tax", "Room"],
  airplane: ["Flight", "flights to Rome", "Ryanair", "easyJet", "fligth", "Plane tickets", "Lufthansa", "Airport"],
  "high-speed-train": ["Train", "train tickets", "Eurostar", "Interrail", "trian", "Train to Paris"],
  "clapper-board": ["Cinema", "Movie", "movies", "movie night", "cinema tickets", "cinem"],
  "ice-cream": ["Ice cream", "icecream", "Gelato", "icecrem"],
  "stuffed-flatbread": ["Kebab", "kebap", "Shawarma", "Gyros"],
  "clinking-beer-mugs": ["Drinks", "Beers", "Pub", "bar", "Night out", "drinks at the bar", "drniks", "Round"],
  "beer-mug": ["Beer", "a pint", "Guinness"],
  "wine-glass": ["Wine", "wine tasting", "2 bottles of wine"],
  "cocktail-glass": ["Cocktails", "Aperol Spritz", "gin tonic", "cocktials", "Sky bar"],
  "p-button": ["Parking", "parking ticket", "Car park", "parkin", "parkign"],
  automobile: ["Car rental", "rent a car", "Sixt", "Car", "car wash"],
  ticket: ["Tickets", "Museum", "museum tickets", "Entry", "Guided tour", "musuem"],
  "wrapped-gift": ["Gift", "gift for Anna", "Present", "Secret Santa", "Presents"],
  "birthday-cake": ["Birthday", "birthday cake", "Cake", "birhtday"],
  "party-popper": ["Party", "New Year", "Wedding", "Launch party", "Bachelor party"],
  "mobile-phone": ["Phone bill", "SIM", "Vodafone"],
  "light-bulb": ["Electricity", "Bills", "electric bill", "British Gas", "elecricity"],
  "globe-with-meridians": ["Internet", "wifi", "Wi-Fi", "Broadband", "intenet"],
  television: ["Netflix", "netflx", "Disney+", "Amazon Prime", "Apple TV"],
  package: ["Amazon", "Parcel", "Shipping", "Post office"],
  pill: ["Pharmacy", "pharmcy", "Ibuprofen", "Medicine"],
  "barber-pole": ["Haircut", "Barber", "hairdresser"],
  "running-shoe": ["Gym", "Shoes", "Sneakers", "Yoga"],
  "money-bag": ["Cash", "ATM", "Money for Mark"],
  coin: ["Tip", "tips"],
  "dog-face": ["Vet", "Dog food"],
  key: ["Escape room", "Keys"],
  "game-die": ["Board games", "Card games", "Game night", "Poker"],
  "video-game": ["Video games", "Playstation", "Nintendo"],
  "beach-with-umbrella": ["Beach", "Sunbeds", "Holiday"],
  hamburger: ["Burger", "burgers", "McDonalds", "Five Guys", "Burger King"],
  sushi: ["Sushi", "suhsi", "sush"],
  croissant: ["Breakfast", "Brunch", "Bakery", "breakfsat", "brekfast"],
  laptop: ["Apple Store", "Laptop"],
  "red-apple": ["Apples", "Fruit"],
  luggage: ["Luggage", "Travel insurance", "Suitcase"],
  bus: ["Bus", "Flixbus", "bus tickets"],
  metro: ["Metro", "Subway", "Tube", "metro tickets"],
  microphone: ["Concert", "Karaoke", "concert tickets", "conert"],
  "roll-of-paper": ["Toilet paper", "toiletpaper"],
  broom: ["Cleaning", "cleaning supplies", "Cleaner"],
  toolbox: ["Repair", "Hardware store", "Home Depot"],

  // ---- shops and brands: people type the shop, not the category ----
  "shopping-cart  ": ["Edeka", "Lidl", "Rewe", "Aldi", "Penny", "Kaufland", "Billa", "Hofer", "Spar", "Migros", "Coop", "Denner", "Mercadona", "Carrefour", "Tesco", "Sainsburys", "Walmart", "Costco", "Kaufand", "Mercadna"],
  "soap  ": ["dm", "Rossmann", "Müller", "Mueller", "Bipa", "Superdrug", "Rossman"],
  "pill  ": ["Apotheke", "Farmacia", "CVS", "Walgreens"],
  "fuel-pump  ": ["Aral", "Shell", "Repsol", "Esso", "BP", "Cepsa", "OMV"],
  "train  ": ["DB", "ÖBB", "OeBB", "SBB", "Renfe", "Deutsche Bahn", "SNCF", "Amtrak"],
  "bus  ": ["Flixbus", "Flixbus nach Prag", "Alsa"],
  "hot-beverage  ": ["Starbucks", "Tchibo", "Starbuks"],
  "couch-and-lamp  ": ["Ikea", "IKEA"],
  "package  ": ["Amazon", "DHL", "Amazn"],
  "taxi  ": ["Uber", "Bolt", "Cabify", "Free Now"],
  "airplane  ": ["Ryanair", "Lufthansa", "Vueling", "easyJet"],
  "hamburger  ": ["McDonalds", "Burger King"],
  "television  ": ["Netflix", "Disney+"],
  "toolbox  ": ["Obi", "Hornbach", "Bauhaus", "Leroy Merlin"],

  // ---- German ----
  "pizza ": ["Pizzaabend", "Pizzen", "Tiefkühlpizza", "Pizzeria", "Piza"],
  "fork-and-knife-with-plate ": ["Abendessen", "Mittagessen", "Essen", "Essen gehen", "Lieferando", "Restaurantbesuch", "Abendesen", "Mittagesen", "Resturant", "Imbiss"],
  "hot-beverage ": ["Kaffee", "Kaffe", "Kafee", "Kaffee und Kuchen", "Kaffeepause", "Milchkaffee", "Cafe"],
  "shopping-cart ": ["Einkauf", "Einkaufen", "Wocheneinkauf", "Großeinkauf", "Supermarkt", "Supermakt", "Supermark", "Rewe", "Edeka", "Lebensmittel", "Einkäufe", "Einkaeufe", "Lebensmitel", "Einkuaf"],
  "taxi ": ["Taxifahrt", "Großraumtaxi", "Über", "Über nach Hause", "Taxi zum Flughafen"],
  "fuel-pump ": ["Sprit", "Tanken", "Tankstelle", "Benzin", "getankt", "Tankfüllung", "Spritkosten", "Tankn", "Bezin"],
  "house ": ["Miete", "Miete November", "Kaltmiete", "Wohnung", "Ferienwohnung", "Kaution", "Nebenkosten", "Ferienhaus", "Meite", "Wohung"],
  "hotel ": ["Hotelzimmer", "Zimmer", "Hotelrechnung", "Kurtaxe", "Jugendherberge", "Hotell"],
  "airplane ": ["Flug", "Flüge", "Fluege", "Hinflug", "Flugticket", "Flug nach Rom", "Flughafen"],
  "high-speed-train ": ["Bahn", "Bahnticket", "Zug", "Zugticket", "Zugfahrt", "ICE Berlin", "Bahncard", "Fahrkarte", "Bahntiket"],
  "clapper-board ": ["Kino", "Kinokarten", "Kinoabend", "Film", "Filmabend"],
  "ice-cream ": ["Eis", "Eisdiele", "Eisbecher"],
  "stuffed-flatbread ": ["Döner", "Doener", "Doner", "Dönerbude", "Dürüm"],
  "clinking-beer-mugs ": ["Getränke", "Getraenke", "Getranke", "Kneipe", "Biergarten", "Kneipentour", "Biere", "Getränk"],
  "beer-mug ": ["Bier", "Weißbier", "Weissbier", "Kasten Bier", "Bierkasten", "Radler"],
  "wine-glass ": ["Wein", "Rotwein", "Glühwein", "Weinprobe", "Weine"],
  "p-button ": ["Parken", "Parkhaus", "Parkticket", "Parkgebühr", "Parkgebühren", "Parkplatz", "Parkschein"],
  "automobile ": ["Mietwagen", "Auto", "Autovermietung", "Autowäsche", "Mietwagn"],
  "ticket ": ["Eintritt", "Eintrittskarten", "Museum", "Stadtführung", "Eintrit", "Karten"],
  "wrapped-gift ": ["Geschenk", "Geschenke", "Geburtstagsgeschenk", "Gutschein", "Geschnek", "Wichteln"],
  "birthday-cake ": ["Geburtstag", "Kuchen", "Apfelkuchen", "Torte", "Geburstag"],
  "party-popper ": ["Party", "Feier", "Silvester", "Hochzeit", "Geburtstagsparty", "JGA", "Hochzeitsfeier"],
  "light-bulb ": ["Strom", "Stromrechnung", "Stadtwerke"],
  "globe-with-meridians ": ["Internet", "WLAN", "Internetrechnung"],
  "television ": ["Rundfunkbeitrag", "GEZ"],
  "mobile-phone ": ["Handy", "Handyvertrag", "Telekom"],
  "pill ": ["Apotheke", "Apoteke", "Medikamente"],
  "barber-pole ": ["Friseur", "Frisör", "Haarschnitt"],
  "green-salad ": ["Salat", "Kartoffelsalat"],
  "steaming-bowl ": ["Suppe", "Kartoffelsuppe", "Nudeln"],
  "soap ": ["Drogerie", "dm", "Rossmann"],
  "toolbox ": ["Baumarkt", "Werkzeug", "Reparatur"],
  "broom ": ["Putzmittel", "Müllbeutel", "Reinigung"],
  "roll-of-paper ": ["Klopapier", "Toilettenpapier"],
  "croissant ": ["Frühstück", "Fruehstueck", "Fruhstuck", "Bäcker", "Brötchen", "Baecker"],
  "money-bag ": ["Bargeld", "Geld für Mark", "Geld über PayPal"],
  "coin ": ["Trinkgeld"],
  "beach-with-umbrella ": ["Urlaub", "Strand", "Kurzurlaub", "Skiurlaub"],
  "luggage ": ["Reise", "Reiseversicherung", "Koffer"],
  "metro ": ["U-Bahn", "S-Bahn", "BVG", "Deutschlandticket", "Monatskarte"],
  "bus ": ["Busfahrt", "Busticket", "Fernbus"],
  "poultry-leg ": ["Grillen", "Grillabend", "Schnitzel", "Metzger"],
  "christmas-tree ": ["Weihnachtsmarkt", "Weihnachten", "Weinachten", "Weihnachtsfeier"],
  "stethoscope ": ["Arzt", "Hautarzt", "Hausarzt"],
  "tooth ": ["Zahnarzt"],
  "dog-face ": ["Tierarzt", "Hundefutter"],
  "skis ": ["Skipass", "Skifahren", "Skiverleih"],
  "bicycle ": ["Fahrrad", "Fahrradverleih", "Radtour"],
  "euro-banknote ": ["Haushaltskasse", "WG-Kasse", "Steuerberater"],

  // ---- Spanish ----
  " pizza": ["Pizzería", "pizzas", "piza"],
  " fork-and-knife-with-plate": ["Cena", "cena con amigos", "Comida", "Almuerzo", "Restaurante", "restaurnte", "Tapas", "Menú del día", "menu del dia", "Glovo", "almuerz"],
  " hot-beverage": ["Café", "cafe", "cafés", "Cafetería", "cafeteria", "café con leche"],
  " shopping-cart": ["Supermercado", "supermecado", "Mercadona", "Compra", "la compra", "compras", "Mercado", "supermerc"],
  " taxi": ["Taxi al aeropuerto", "Cabify", "taxis"],
  " fuel-pump": ["Gasolina", "gasolna", "Gasolinera", "Repsol", "gasolin"],
  " house": ["Alquiler", "alquiler noviembre", "alquier", "Piso", "Fianza", "Casa rural", "alquile"],
  " hotel": ["Hostal", "Habitación", "habitacion", "Hotel en Madrid"],
  " airplane": ["Vuelo", "Vuelos", "vuelos a Roma", "Vueling", "Iberia", "Avión", "avion", "veulo"],
  " high-speed-train": ["Tren", "AVE Madrid", "billete de tren", "trenes"],
  " clapper-board": ["Cine", "Película", "pelicula", "pelis"],
  " ice-cream": ["Helado", "helados", "Heladería", "heldo"],
  " clinking-beer-mugs": ["Cañas", "canas", "Cervezas", "Bebidas", "Ronda", "cervesas"],
  " beer-mug": ["Cerveza", "una caña", "cervza"],
  " wine-glass": ["Vino", "vinos", "Sangría"],
  " cocktail-glass": ["Copas", "Cócteles", "Chupitos"],
  " p-button": ["Aparcamiento", "Parking", "Garaje", "aparcamieno"],
  " automobile": ["Coche", "Alquiler de coche", "coche de alquiler"],
  " ticket": ["Entradas", "Museo", "entradas museo", "Excursión", "entrdas"],
  " wrapped-gift": ["Regalo", "regalos", "regalo para Ana", "Amigo invisible", "reglao"],
  " birthday-cake": ["Cumpleaños", "cumpleanos", "Tarta", "cumple", "cumpleaño"],
  " party-popper": ["Fiesta", "Nochevieja", "Boda", "Despedida de soltero"],
  " light-bulb": ["Luz", "Electricidad", "Iberdrola"],
  " droplet": ["Agua", "Piscina"],
  " pill": ["Farmacia", "farmcia", "Medicamentos"],
  " barber-pole": ["Peluquería", "peluqueria", "Corte de pelo"],
  " croissant": ["Desayuno", "desayunos", "Panadería", "desyuno"],
  " sandwich": ["Bocadillo", "bocadillos", "Bocata"],
  " pot-of-food": ["Paella"],
  " cooking": ["Tortilla"],
  " beach-with-umbrella": ["Playa", "Vacaciones", "Hamacas"],
  " luggage": ["Viaje", "Maletas", "Equipaje"],
  " mobile-phone": ["Móvil", "movil", "Recarga"],
  " money-bag": ["Efectivo", "Dinero"],
  " coin": ["Propina"],
  " euro-banknote": ["Bote", "Bizum"],
  " soccer-ball": ["Fútbol", "futbol", "Partido"],
  " running-shoe": ["Gimnasio", "gimnsio"],
  " stethoscope": ["Médico", "medico", "Fisio"],
  " motorway": ["Peaje", "peajes", "Autopista"],
  " bus": ["Autobús", "autobus", "Alsa"],
  " french-fries": ["Patatas bravas", "bravas"],
  " tropical-drink": ["Piña colada", "pina colada"],
};

/** Must stay the receipt: names, ordinary words, and words that only look like one of ours. */
const RECEIPT = [
  "", " ", "x", "ab", "Stuff", "Misc", "Sonstiges", "Varios", "Test", "Thanks", "for Mark", "Mark", "Marc", "Ben", "Tom", "Tim", "Max", "Sam",
  "Anna", "Paul", "Hanna", "Rosa", "Clara", "Martin", "Marina", "Marie", "Karen", "Peter", "Philip", "Carl", "Carmen", "Pablo", "Laura", "Lena",
  "Luis", "Lukas", "Felix", "Franz Josef", "Polo", "Stefan", "Sarah", "Simon", "Sofia", "Hugo", "Bruno", "Mario", "Diego", "Elena", "Emma",
  "Chris", "Tina", "Nina", "Nico", "Lisa", "Alex", "Toni", "Jorge", "Julia", "Jonas", "Jakob", "David", "Daniel", "Moritz", "Florian", "Tobias",
  "Katrin", "Andrea", "Bob", "Alice", "Carol", "Dan", "Erin", "Malta", "Lisbon", "Berlin", "München", "Madrid", "Barcelona", "Paris",
  "Schweinebraten", "Schwein", "Rente", "Eisen", "Feierabend", "Preis", "Kreis", "Ausweis", "Bürgeramt", "Bär", "Tür", "für alle", "the rest",
  "ice", "tax", "care", "trail", "story", "bench", "waiter", "Automat", "past", "half", "split", "share", "total", "Día 1",
  "día", "night", "table", "mesa", "Saturday", "Samstag", "sábado", "November", "weekend", "Wochenende", "finde", "thing", "Sache", "cosa",
  "order", "Bestellung", "pedido", "ride", "trip", "van", "abc", "asdf", "qwert", "123", "42,50", "???", "…", "👍", "ok", "yes", "nein", "más",
  "Rechnung", "invoice", "factura", "Abrechnung", "Ausgleich", "what I owe you", "lo que te debo", "sal", "Salz",
];

const cases = Object.entries(EXPECTED).flatMap(([id, descriptions]) => descriptions.map((d) => [d, id.trim()] as const));

test("the table is the size the brief asks for, in three languages", () => {
  assert.ok(cases.length >= 200, `${cases.length} descriptions`);
  for (const [, id] of cases) assert.ok(OBJECT_DATA.some(([known]) => known === id), `${id} is a picture`);
});

test("a description gets its picture: tidy, lazy, half-typed or misspelt", () => {
  const wrong = cases.filter(([d, id]) => objectFor(d) !== id).map(([d, id]) => `"${d}": ${objectFor(d)}, not ${id}`);
  assert.deepEqual(wrong, []);
});

test("when it isn't clear, the receipt stays", () => {
  const wrong = RECEIPT.filter((d) => objectFor(d) !== DEFAULT_OBJECT).map((d) => `"${d}": ${objectFor(d)}`);
  assert.deepEqual(wrong, []);
});

test("the word that comes first wins", () => {
  assert.equal(objectFor("Taxi to dinner"), "taxi");
  assert.equal(objectFor("Dinner, then taxi"), "fork-and-knife-with-plate");
  assert.equal(objectFor("Kaffee und Kuchen"), "hot-beverage");
  // A known word anywhere comes before a guess at a half-typed or misspelt one.
  assert.equal(objectFor("Launhc pizza"), "pizza");
});

test("while typing, the picture doesn't pass through a wrong one on the way to a common word", () => {
  const path = (word: string) => [...word].map((_, i) => objectFor(word.slice(0, i + 1)));
  for (const [word, id] of [["taxi", "taxi"], ["pizza", "pizza"], ["coffee", "hot-beverage"], ["restaurant", "fork-and-knife-with-plate"], ["supermarkt", "shopping-cart"], ["miete", "house"], ["gasolina", "fuel-pump"]] as const)
    assert.deepEqual([...new Set(path(word))].filter((o) => o !== DEFAULT_OBJECT), [id], word);
});

test("a picture chosen by hand is never replaced", () => {
  assert.equal(objectOf({ icon: "sushi", description: "Pizza" }), "sushi");
  assert.equal(objectOf({ icon: "not-a-picture", description: "Pizza" }), "pizza");
  assert.equal(objectOf({ description: "Pizza" }), "pizza");
});

test("the picker's search forgives the same things", () => {
  const first = (q: string) => searchObjects(q)[0]?.id;
  assert.equal(searchObjects("").length, OBJECT_DATA.length);
  for (const [q, id] of [["piza", "pizza"], ["Döner", "stuffed-flatbread"], ["doener", "stuffed-flatbread"], ["helado", "ice-cream"], ["Supermakt", "shopping-cart"], ["sprit", "fuel-pump"], ["alquiler", "house"], ["kino", "clapper-board"]] as const) assert.equal(first(q), id, q);
  assert.ok(searchObjects("gesch").some((o) => o.id === "wrapped-gift"));
  assert.ok(searchObjects("cerv").some((o) => o.id === "beer-mug"));
  assert.ok(searchObjects("fork").some((o) => o.id === "fork-and-knife"));
  assert.deepEqual(searchObjects("zzzz"), []);
});

test("every word in the table belongs to a picture that exists, and to one picture only", () => {
  const seen = new Map<string, string>();
  const clean = (w: string) => w.trim().replace(/^~/, "").replace(/^\*|\*$/g, "").toLowerCase();
  const stop = new Set(NOT_THESE.split(",").map((w) => w.trim()));
  for (const [id, ...languages] of WORDS) {
    assert.ok(OBJECT_DATA.some(([known]) => known === id), `${id} is a picture`);
    for (const word of languages.join(",").split(",").map(clean).filter(Boolean)) {
      assert.ok(!seen.has(word) || seen.get(word) === id, `"${word}" is under ${seen.get(word)} and ${id}`);
      assert.ok(!stop.has(word), `"${word}" is in the table and in the list of words to leave alone`);
      seen.set(word, id);
    }
  }
});

test("small and fast: under 20 KB gzipped, under a millisecond a match", () => {
  const here = import.meta.dirname;
  // As it ships: the words without this file's notes, and the matcher without its comments.
  const code = readFileSync(join(here, "objects.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const bytes = gzipSync(JSON.stringify([WORDS, NOT_THESE, NOT_THESE_AS_WRITTEN]) + code).length;
  assert.ok(bytes < 20_000, `${bytes} bytes gzipped`);
  const all = [...cases.map(([d]) => d), ...RECEIPT];
  for (const d of all) objectFor(d);
  const started = performance.now();
  for (let i = 0; i < 20; i++) for (const d of all) objectFor(d);
  const each = (performance.now() - started) / (20 * all.length);
  assert.ok(each < 1, `${each.toFixed(3)} ms a match`);
  console.log(`  ${cases.length} descriptions, ${RECEIPT.length} that stay the receipt; ${bytes} bytes gzipped; ${each.toFixed(3)} ms a match`);
});
