import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CONCEPT_LIST, DEFAULT_OBJECT, match, objectFor, pictureOf, searchObjects } from "./objects.ts";
import { BRANDS } from "./objects.brands.ts";
import { CONCEPTS } from "./objects.concepts.ts";
import { NOT_THESE, NOT_THESE_AS_WRITTEN, WORDS } from "./objects.words.ts";

const offered = (id: string) => CONCEPT_LIST.some((c) => c.id === id);

/** What people type, and the picture it should get. English, German, Spanish; tidy, lazy and misspelt. */
const EXPECTED: [concept: string, descriptions: string[]][] = [
  // ---- English ----
  ["pizza", ["Pizza", "pizza night", "2 pizzas", "piz", "pizz", "piza", "Pizzza", "pizaa", "Dominos", "Pizza Hut"]],
  ["restaurant-meal", ["Dinner", "dinner at Luigi's", "Lunch", "lunhc", "Restaurant", "restuarant", "resturant", "restaraunt", "Food", "dinne", "Business lunch"]],
  ["food-delivery", ["Uber Eats", "Deliveroo"]],
  ["takeaway", ["takeaway"]],
  ["coffee", ["Coffee", "cofee", "coffe", "coffee and cake", "Starbucks", "flat white", "2 coffees", "Cappuccino", "capuccino", "cappucino", "Espresso"]],
  ["groceries", ["Groceries", "groceries Lidl", "grocery shopping", "Supermarket", "supermaket", "Tesco", "weekly shop", "Aldi", "Whole Foods", "superm"]],
  ["taxi", ["Taxi", "taxi home", "Uber", "uber to airport", "Bolt", "cab", "Lyft", "taxis", "Free Now", "Cabify"]],
  ["fuel", ["Fuel", "Petrol", "gas", "Gas station", "Shell", "petrol for the trip", "Diesel", "petorl"]],
  ["rent", ["Rent", "rent November", "apartment", "apartmnet"]],
  ["holiday-rental", ["Airbnb", "airbnb Lisbon", "Airbnn", "Holiday home"]],
  ["security-deposit", ["Deposit"]],
  ["hotel", ["Hotel", "hotel 2 nights", "Booking.com", "hotle", "hotell", "Holiday Inn", "Room"]],
  ["hostel", ["Hostel"]],
  ["city-tax", ["City tax"]],
  ["flights", ["Flight", "flights to Rome", "Ryanair", "easyJet", "fligth", "Plane tickets", "Lufthansa", "Airport"]],
  ["train-tickets", ["Train", "train tickets", "Eurostar", "Interrail", "trian", "Train to Paris"]],
  ["cinema", ["Cinema", "Movie", "movies", "movie night", "cinema tickets", "cinem"]],
  ["ice-cream", ["Ice cream", "icecream", "Gelato", "icecrem"]],
  ["kebab", ["Kebab", "kebap", "Shawarma", "Gyros"]],
  ["beer", ["Drinks", "Beers", "Pub", "bar", "Night out", "drinks at the bar", "drniks", "Round"]],
  ["beer", ["Beer", "a pint", "Guinness"]],
  ["wine", ["Wine", "wine tasting", "2 bottles of wine"]],
  ["cocktails", ["Cocktails", "Aperol Spritz", "gin tonic", "cocktials", "Sky bar"]],
  ["parking", ["Parking", "parking ticket", "Car park", "parkin", "parkign"]],
  ["car-rental", ["Car rental", "rent a car", "Sixt"]],
  ["car", ["Car"]],
  ["car-wash", ["car wash"]],
  ["event-tickets", ["Tickets", "Entry"]],
  ["museum", ["Museum", "museum tickets", "musuem"]],
  ["guided-tour", ["Guided tour"]],
  ["gifts", ["Gift", "gift for Anna", "Present", "Secret Santa", "Presents"]],
  ["cake", ["Birthday", "birthday cake", "Cake", "birhtday"]],
  ["party-supplies", ["Party", "New Year", "Launch party", "Bachelor party"]],
  ["wedding", ["Wedding"]],
  ["mobile-plan", ["Phone bill", "SIM", "Vodafone"]],
  ["electricity", ["Electricity", "electric bill", "British Gas", "elecricity"]],
  ["utilities", ["Bills"]],
  ["internet", ["Internet", "wifi", "Wi-Fi", "Broadband", "intenet"]],
  ["streaming", ["Netflix", "netflx", "Disney+", "Amazon Prime", "Apple TV"]],
  ["shipping", ["Amazon", "Parcel", "Shipping"]],
  ["postage", ["Post office"]],
  ["pharmacy", ["Pharmacy", "pharmcy", "Ibuprofen", "Medicine"]],
  ["haircut", ["Haircut", "Barber", "hairdresser"]],
  ["gym", ["Gym", "Yoga"]],
  ["running-gear", ["Shoes", "Sneakers"]],
  ["cash", ["Cash", "ATM", "Money for Mark"]],
  ["cash", ["Tip", "tips"]],
  ["vet", ["Vet"]],
  ["pet-food", ["Dog food"]],
  ["escape-room", ["Escape room"]],
  ["keys", ["Keys"]],
  ["board-games", ["Board games", "Card games", "Game night", "Poker"]],
  ["video-games", ["Video games", "Playstation", "Nintendo"]],
  ["beach-rental", ["Beach", "Sunbeds", "Holiday"]],
  ["burgers", ["Burger", "burgers", "McDonalds", "Five Guys", "Burger King"]],
  ["sushi", ["Sushi", "suhsi", "sush"]],
  ["brunch", ["Breakfast", "Brunch", "breakfsat", "brekfast"]],
  ["bakery", ["Bakery"]],
  ["computers", ["Apple Store", "Laptop"]],
  ["fruit", ["Apples", "Fruit"]],
  ["luggage", ["Luggage", "Suitcase"]],
  ["travel-insurance", ["Travel insurance"]],
  ["bus", ["Bus", "Flixbus", "bus tickets"]],
  ["metro", ["Metro", "Subway", "Tube", "metro tickets"]],
  ["concert", ["Concert", "concert tickets", "conert"]],
  ["karaoke", ["Karaoke"]],
  ["toiletries", ["Toilet paper", "toiletpaper"]],
  ["cleaning", ["Cleaning", "cleaning supplies", "Cleaner"]],
  ["tools", ["Repair", "Hardware store", "Home Depot"]],

  // ---- shops and brands: people type the shop, not the category ----
  ["groceries", ["Edeka", "Lidl", "Rewe", "Aldi", "Penny", "Kaufland", "Billa", "Hofer", "Spar", "Migros", "Coop", "Denner", "Mercadona", "Carrefour", "Tesco", "Sainsburys", "Walmart", "Costco", "Kaufand", "Mercadna"]],
  ["drugstore", ["dm", "Rossmann", "Müller", "Mueller", "Bipa", "Superdrug", "Rossman"]],
  ["pharmacy", ["Apotheke", "Farmacia", "CVS", "Walgreens"]],
  ["fuel", ["Aral", "Shell", "Repsol", "Esso", "BP", "Cepsa", "OMV"]],
  ["train-tickets", ["DB", "ÖBB", "OeBB", "SBB", "Renfe", "Deutsche Bahn", "SNCF", "Amtrak"]],
  ["bus", ["Flixbus", "Flixbus nach Prag", "Alsa"]],
  ["coffee", ["Starbucks", "Tchibo", "Starbuks"]],
  ["furniture", ["Ikea", "IKEA"]],
  ["shipping", ["Amazon", "DHL", "Amazn"]],
  ["taxi", ["Uber", "Bolt", "Cabify", "Free Now"]],
  ["flights", ["Ryanair", "Lufthansa", "Vueling", "easyJet"]],
  ["burgers", ["McDonalds", "Burger King"]],
  ["streaming", ["Netflix", "Disney+"]],
  ["tools", ["Obi", "Hornbach", "Bauhaus", "Leroy Merlin"]],

  // ---- German ----
  ["pizza", ["Pizzaabend", "Pizzen", "Tiefkühlpizza", "Pizzeria", "Piza"]],
  ["restaurant-meal", ["Abendessen", "Mittagessen", "Essen", "Essen gehen", "Restaurantbesuch", "Abendesen", "Mittagesen", "Resturant", "Imbiss"]],
  ["food-delivery", ["Lieferando"]],
  ["coffee", ["Kaffee", "Kaffe", "Kafee", "Kaffee und Kuchen", "Kaffeepause", "Milchkaffee", "Cafe"]],
  ["groceries", ["Einkauf", "Einkaufen", "Wocheneinkauf", "Großeinkauf", "Supermarkt", "Supermakt", "Supermark", "Rewe", "Edeka", "Lebensmittel", "Einkäufe", "Einkaeufe", "Lebensmitel", "Einkuaf"]],
  ["taxi", ["Taxifahrt", "Großraumtaxi", "Über", "Über nach Hause", "Taxi zum Flughafen"]],
  ["fuel", ["Sprit", "Tanken", "Tankstelle", "Benzin", "getankt", "Tankfüllung", "Spritkosten", "Tankn", "Bezin"]],
  ["rent", ["Miete", "Miete November", "Kaltmiete", "Wohnung", "Meite", "Wohung"]],
  ["holiday-rental", ["Ferienwohnung", "Ferienhaus"]],
  ["security-deposit", ["Kaution"]],
  ["utilities", ["Nebenkosten"]],
  ["hotel", ["Hotelzimmer", "Zimmer", "Hotelrechnung", "Hotell"]],
  ["city-tax", ["Kurtaxe"]],
  ["hostel", ["Jugendherberge"]],
  ["flights", ["Flug", "Flüge", "Fluege", "Hinflug", "Flugticket", "Flug nach Rom", "Flughafen"]],
  ["train-tickets", ["Bahn", "Bahnticket", "Zug", "Zugticket", "Zugfahrt", "ICE Berlin", "Bahncard", "Fahrkarte", "Bahntiket"]],
  ["cinema", ["Kino", "Kinokarten", "Kinoabend", "Film", "Filmabend"]],
  ["ice-cream", ["Eis", "Eisdiele", "Eisbecher"]],
  ["kebab", ["Döner", "Doener", "Doner", "Dönerbude", "Dürüm"]],
  ["beer", ["Getränke", "Getraenke", "Getranke", "Kneipe", "Biergarten", "Kneipentour", "Biere", "Getränk"]],
  ["beer", ["Bier", "Weißbier", "Weissbier", "Kasten Bier", "Bierkasten", "Radler"]],
  ["wine", ["Wein", "Rotwein", "Glühwein", "Weinprobe", "Weine"]],
  ["parking", ["Parken", "Parkhaus", "Parkticket", "Parkgebühr", "Parkgebühren", "Parkplatz", "Parkschein"]],
  ["car-rental", ["Mietwagen", "Autovermietung", "Mietwagn"]],
  ["car", ["Auto"]],
  ["car-wash", ["Autowäsche"]],
  ["event-tickets", ["Eintritt", "Eintrittskarten", "Eintrit", "Karten"]],
  ["museum", ["Museum"]],
  ["guided-tour", ["Stadtführung"]],
  ["gifts", ["Geschenk", "Geschenke", "Geburtstagsgeschenk", "Geschnek", "Wichteln"]],
  ["gift-card", ["Gutschein"]],
  ["cake", ["Geburtstag", "Kuchen", "Apfelkuchen", "Torte", "Geburstag"]],
  ["party-supplies", ["Party", "Feier", "Silvester", "Geburtstagsparty", "JGA", "Hochzeitsfeier"]],
  ["wedding", ["Hochzeit"]],
  ["electricity", ["Strom", "Stromrechnung", "Stadtwerke"]],
  ["internet", ["Internet", "WLAN", "Internetrechnung"]],
  ["television", ["Rundfunkbeitrag", "GEZ"]],
  ["mobile-plan", ["Handy", "Handyvertrag", "Telekom"]],
  ["pharmacy", ["Apotheke", "Apoteke", "Medikamente"]],
  ["haircut", ["Friseur", "Frisör", "Haarschnitt"]],
  ["salad", ["Salat", "Kartoffelsalat"]],
  ["noodle-soup", ["Suppe", "Kartoffelsuppe", "Nudeln"]],
  ["drugstore", ["Drogerie", "dm", "Rossmann"]],
  ["tools", ["Baumarkt", "Werkzeug", "Reparatur"]],
  ["cleaning", ["Putzmittel", "Müllbeutel", "Reinigung"]],
  ["toiletries", ["Klopapier", "Toilettenpapier"]],
  ["brunch", ["Frühstück", "Fruehstueck", "Fruhstuck"]],
  ["bakery", ["Bäcker", "Brötchen", "Baecker"]],
  ["cash", ["Bargeld", "Geld für Mark", "Geld über PayPal"]],
  ["cash", ["Trinkgeld"]],
  ["beach-rental", ["Urlaub", "Strand", "Kurzurlaub", "Skiurlaub"]],
  ["luggage", ["Reise", "Koffer"]],
  ["travel-insurance", ["Reiseversicherung"]],
  ["metro", ["U-Bahn", "S-Bahn", "BVG"]],
  ["transit-pass", ["Deutschlandticket", "Monatskarte"]],
  ["bus", ["Busfahrt", "Busticket", "Fernbus"]],
  ["barbecue", ["Grillen", "Grillabend"]],
  ["fried-chicken", ["Schnitzel", "Metzger"]],
  ["christmas", ["Weihnachtsmarkt", "Weihnachten", "Weinachten", "Weihnachtsfeier"]],
  ["medical-visit", ["Arzt", "Hautarzt", "Hausarzt"]],
  ["dentist", ["Zahnarzt"]],
  ["vet", ["Tierarzt"]],
  ["pet-food", ["Hundefutter"]],
  ["ski-passes", ["Skipass"]],
  ["ski-equipment", ["Skifahren", "Skiverleih"]],
  ["bicycle", ["Fahrrad", "Fahrradverleih", "Radtour"]],
  ["group-fund", ["Haushaltskasse", "WG-Kasse"]],
  ["taxes", ["Steuerberater"]],

  // ---- Spanish ----
  ["pizza", ["Pizzería", "pizzas", "piza"]],
  ["restaurant-meal", ["Cena", "cena con amigos", "Comida", "Almuerzo", "Restaurante", "restaurnte", "Menú del día", "menu del dia", "almuerz"]],
  ["tapas", ["Tapas"]],
  ["food-delivery", ["Glovo"]],
  ["coffee", ["Café", "cafe", "cafés", "Cafetería", "cafeteria", "café con leche"]],
  ["groceries", ["Supermercado", "supermecado", "Mercadona", "Compra", "la compra", "compras", "supermerc"]],
  ["market", ["Mercado"]],
  ["taxi", ["Taxi al aeropuerto", "Cabify", "taxis"]],
  ["fuel", ["Gasolina", "gasolna", "Gasolinera", "Repsol", "gasolin"]],
  ["rent", ["Alquiler", "alquiler noviembre", "alquier", "Piso", "alquile"]],
  ["security-deposit", ["Fianza"]],
  ["holiday-rental", ["Casa rural"]],
  ["hotel", ["Hostal", "Habitación", "habitacion", "Hotel en Madrid"]],
  ["flights", ["Vuelo", "Vuelos", "vuelos a Roma", "Vueling", "Iberia", "Avión", "avion", "veulo"]],
  ["train-tickets", ["Tren", "AVE Madrid", "billete de tren", "trenes"]],
  ["cinema", ["Cine", "Película", "pelicula", "pelis"]],
  ["ice-cream", ["Helado", "helados", "Heladería", "heldo"]],
  ["beer", ["Cañas", "canas", "Cervezas", "Bebidas", "Ronda", "cervesas"]],
  ["beer", ["Cerveza", "una caña", "cervza"]],
  ["wine", ["Vino", "vinos", "Sangría"]],
  ["cocktails", ["Copas", "Cócteles"]],
  ["spirits", ["Chupitos"]],
  ["parking", ["Aparcamiento", "Parking", "Garaje", "aparcamieno"]],
  ["car", ["Coche"]],
  ["car-rental", ["Alquiler de coche", "coche de alquiler"]],
  ["event-tickets", ["Entradas", "entradas museo", "Excursión", "entrdas"]],
  ["museum", ["Museo"]],
  ["gifts", ["Regalo", "regalos", "regalo para Ana", "Amigo invisible", "reglao"]],
  ["cake", ["Cumpleaños", "cumpleanos", "Tarta", "cumple", "cumpleaño"]],
  ["party-supplies", ["Fiesta", "Nochevieja", "Despedida de soltero"]],
  ["wedding", ["Boda"]],
  ["electricity", ["Luz", "Electricidad", "Iberdrola"]],
  ["water-bill", ["Agua"]],
  ["pool", ["Piscina"]],
  ["pharmacy", ["Farmacia", "farmcia", "Medicamentos"]],
  ["haircut", ["Peluquería", "peluqueria", "Corte de pelo"]],
  ["brunch", ["Desayuno", "desayunos", "desyuno"]],
  ["bakery", ["Panadería"]],
  ["sandwiches", ["Bocadillo", "bocadillos", "Bocata"]],
  ["shared-cooking", ["Paella"]],
  ["shared-cooking", ["Tortilla"]],
  ["beach-rental", ["Playa", "Vacaciones", "Hamacas"]],
  ["luggage", ["Viaje", "Maletas", "Equipaje"]],
  ["mobile-plan", ["Móvil", "movil", "Recarga"]],
  ["cash", ["Efectivo", "Dinero"]],
  ["cash", ["Propina"]],
  ["group-fund", ["Bote"]],
  ["cash", ["Bizum"]],
  ["football", ["Fútbol", "futbol"]],
  ["sports-tickets", ["Partido"]],
  ["gym", ["Gimnasio", "gimnsio"]],
  ["medical-visit", ["Médico", "medico", "Fisio"]],
  ["road-tolls", ["Peaje", "peajes", "Autopista"]],
  ["bus", ["Autobús", "autobus", "Alsa"]],
  ["fries", ["Patatas bravas", "bravas"]],
  ["cocktails", ["Piña colada", "pina colada"]],
];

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

const cases = EXPECTED.flatMap(([id, descriptions]) => descriptions.map((d) => [d, id] as const));

test("the table is the size the brief asks for, in three languages", () => {
  assert.ok(cases.length >= 200, `${cases.length} descriptions`);
  for (const [, id] of cases) assert.ok(offered(id), `${id} is a concept with a picture`);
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
  assert.equal(objectFor("Dinner, then taxi"), "restaurant-meal");
  assert.equal(objectFor("Kaffee und Kuchen"), "coffee");
  // A known word anywhere comes before a guess at a half-typed or misspelt one.
  assert.equal(objectFor("Launhc pizza"), "pizza");
});

test("a shop or brand anywhere comes before an ordinary word, as the brief orders it", () => {
  assert.deepEqual(match("Coffee at Edeka"), { concept: "groceries", from: "brand" });
  assert.deepEqual(match("Dinner at McDonald's"), { concept: "burgers", from: "brand" });
  assert.deepEqual(match("Flixbus nach Prag"), { concept: "bus", from: "brand" });
  assert.deepEqual(match("Starbuks"), { concept: "coffee", from: "brand" });
  assert.deepEqual(match("Coffee"), { concept: "coffee", from: "word" });
  assert.deepEqual(match("Kolo"), { concept: DEFAULT_OBJECT, from: "none" });
  // A brand is matched as written, not by endings: apples are fruit, not computers.
  assert.equal(objectFor("Apples"), "fruit");
  assert.equal(objectFor("Apple"), "computers");
  // A word the tables know beats a brand one slip away from it: a shelf is furniture, not Shell.
  assert.equal(objectFor("Shelf"), "furniture");
});

test("while typing, the picture doesn't pass through a wrong one on the way to a common word", () => {
  const path = (word: string) => [...word].map((_, i) => objectFor(word.slice(0, i + 1)));
  for (const [word, id] of [["taxi", "taxi"], ["pizza", "pizza"], ["coffee", "coffee"], ["restaurant", "restaurant-meal"], ["supermarkt", "groceries"], ["miete", "rent"], ["gasolina", "fuel"]] as const)
    assert.deepEqual([...new Set(path(word))].filter((o) => o !== DEFAULT_OBJECT), [id], word);
});

test("a picture chosen by hand is never replaced; ids from before our own set still mean the same thing", () => {
  const shown = (icon: string | undefined, description: string) => pictureOf({ id: "e1", icon, description }).concept;
  assert.equal(shown("sushi", "Pizza"), "sushi");
  assert.equal(shown("not-a-picture", "Pizza"), "pizza");
  assert.equal(shown(undefined, "Pizza"), "pizza");
  // Expenses made with the Fluent set stored its ids.
  assert.equal(shown("hot-beverage", "Kolo"), "coffee");
  assert.equal(shown("clinking-beer-mugs", "x"), "beer");
  assert.equal(shown("fork-and-knife-with-plate", "x"), "restaurant-meal");
  assert.equal(shown("ticket", "x"), "event-tickets");
  for (const [id, legacy] of CONCEPTS) for (const old of legacy.split(" ").filter(Boolean)) if (id !== DEFAULT_OBJECT) assert.notEqual(shown(old, "Kolo"), DEFAULT_OBJECT, old);
});

test("what decides the picture, in order: picked, taught, the group, brands, words, the receipt", () => {
  const learned = { taught: (d: string) => (/kolo/i.test(d) ? "coffee" : undefined), group: new Map([["kolo", "bakery"], ["eis bei luigi", "ice-cream"]]) };
  const why = (description: string, icon?: string) => {
    const p = pictureOf({ id: "e1", icon, description }, learned);
    return `${p.concept} ${p.why}`;
  };
  assert.equal(why("Kolo", "tea"), "tea picked");
  assert.equal(why("Kolo"), "coffee taught");
  assert.equal(why("Eis bei Luigi "), "ice-cream group");
  assert.equal(why("Edeka"), "groceries brand");
  assert.equal(why("Coffee"), "coffee word");
  assert.equal(why("Luigi"), "receipt none");
});

test("variants: an ordinary word varies by expense; a name looks the same every time", () => {
  const variant = (id: string, description: string) => pictureOf({ id, description }).variant;
  // Coffee has five: a list of coffees isn't one coffee over and over.
  const coffees = new Set(Array.from({ length: 40 }, (_, i) => variant(`expense-${i}`, "Coffee")));
  assert.ok(coffees.size >= 4, `${coffees.size} coffees`);
  // Every "Edeka" (and "edeka ", "EDEKA") is the same picture, whoever adds it.
  const edekas = new Set(Array.from({ length: 40 }, (_, i) => variant(`expense-${i}`, ["Edeka", "edeka ", "EDEKA"][i % 3]!)));
  assert.equal(edekas.size, 1);
  // A picture picked by hand: the concept is fixed, the variant follows the name.
  assert.equal(new Set(Array.from({ length: 20 }, (_, i) => pictureOf({ id: `e${i}`, icon: "coffee", description: "Kolo" }).variant)).size, 1);
  // What nothing matches: one of the receipt's variants, chosen by the name, so different places look different.
  const places = new Set(["Kolo", "Bar Pinocho", "Museo Sorolla", "Zur Linde", "Luigi", "Casa Mono", "Tante Emma"].map((d) => variant("x", d)));
  assert.ok(places.size >= 3, `${places.size} placeholders`);
  assert.equal(variant("a", "Zur Linde"), variant("b", "zur linde"));
});

test("the picker's search forgives the same things, in all three languages", () => {
  const first = (q: string) => searchObjects(q)[0]?.id;
  assert.equal(searchObjects("").length, CONCEPT_LIST.length);
  for (const [q, id] of [["piza", "pizza"], ["Döner", "kebab"], ["doener", "kebab"], ["helado", "ice-cream"], ["Supermakt", "groceries"], ["sprit", "fuel"], ["alquiler", "rent"], ["kino", "cinema"], ["Kaffee", "coffee"], ["café", "coffee"], ["edeka", "groceries"], ["Bäckerei", "bakery"], ["panaderia", "bakery"]] as const) assert.equal(first(q), id, q);
  assert.ok(searchObjects("gesch").some((o) => o.id === "gifts"));
  assert.ok(searchObjects("cerv").some((o) => o.id === "beer"));
  assert.ok(searchObjects("Gemüse").some((o) => o.id === "produce"));
  assert.deepEqual(searchObjects("zzzz"), []);
});

test("every concept in notes/objects-v1/concepts.md is here; every one with a picture has a file", () => {
  assert.equal(CONCEPTS.length, 189);
  assert.equal(new Set(CONCEPTS.map(([id]) => id)).size, CONCEPTS.length);
  const pub = join(import.meta.dirname, "../../public/objects");
  for (const c of CONCEPT_LIST) {
    if (c.variants.length) for (const n of c.variants) for (const px of [128, 256]) assert.ok(existsSync(join(pub, `v1/${c.id}--${n}.${px}.webp`)), `${c.id}--${n}.${px}`);
    else assert.ok(existsSync(join(pub, `${c.fluent}.webp`)), `${c.id} on Fluent: ${c.fluent}`);
  }
  // The neutral picture is ours, in five variants: unknown names need it most.
  assert.deepEqual(CONCEPT_LIST.find((c) => c.id === DEFAULT_OBJECT)?.variants, [1, 2, 3, 4, 5]);
});

test("every word and brand belongs to a concept with a picture, and to one concept only", () => {
  const seen = new Map<string, string>();
  const clean = (w: string) => w.trim().replace(/^~/, "").replace(/^\*|\*$/g, "").toLowerCase();
  const stop = new Set(NOT_THESE.split(",").map((w) => w.trim()));
  for (const [id, ...languages] of [...WORDS, ...BRANDS]) {
    assert.ok(offered(id), `${id} is a concept with a picture`);
    for (const word of languages.join(",").split(",").map(clean).filter(Boolean)) {
      assert.ok(!seen.has(word) || seen.get(word) === id, `"${word}" is under ${seen.get(word)} and ${id}`);
      assert.ok(!stop.has(word), `"${word}" is in the table and in the list of words to leave alone`);
      seen.set(word, id);
    }
  }
});

test("small and fast: under 20 KB gzipped, under a millisecond a match", () => {
  const here = import.meta.dirname;
  // About as it ships: the tables without these files' notes, and the matcher (from folding to the match; not
  // the pictures, variants and search around it) without its comments and indentation.
  const file = readFileSync(join(here, "objects.ts"), "utf8");
  const code = file.slice(file.indexOf("export const fold"), file.indexOf("export const objectFor")).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/^\s+/gm, "");
  const bytes = gzipSync(JSON.stringify([WORDS, BRANDS, NOT_THESE, NOT_THESE_AS_WRITTEN]) + code).length;
  assert.ok(bytes < 20_000, `${bytes} bytes gzipped`);
  const all = [...cases.map(([d]) => d), ...RECEIPT];
  for (const d of all) objectFor(d);
  const started = performance.now();
  for (let i = 0; i < 20; i++) for (const d of all) objectFor(d);
  const each = (performance.now() - started) / (20 * all.length);
  assert.ok(each < 1, `${each.toFixed(3)} ms a match`);
  console.log(`  ${cases.length} descriptions, ${RECEIPT.length} that stay the receipt; ${bytes} bytes gzipped; ${each.toFixed(3)} ms a match`);
});
