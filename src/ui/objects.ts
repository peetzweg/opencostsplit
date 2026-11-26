import { OBJECT_DATA } from "./objects.data";

/**
 * The objects that stand for expenses: 3D emoji from Microsoft's Fluent set, the one place the app
 * has colour. An expense gets the one its description points to, unless someone chose another.
 */
export interface Thing {
  id: string;
  name: string;
  words: string[];
}

export const OBJECTS: Thing[] = OBJECT_DATA.map(([id, name, words]) => ({ id, name, words: words.split(" ") }));
const byId = new Map(OBJECTS.map((o) => [o.id, o]));
export const DEFAULT_OBJECT = "receipt";
export const PAYMENT_OBJECT = "coin";
export const objectUrl = (id: string) => `/objects/${byId.has(id) ? id : DEFAULT_OBJECT}.webp`;

/**
 * What people actually type: brands, everyday words, some German and Spanish. Checked in order, so the more
 * particular come first ("uber eats" before "uber", "coffee" before "food").
 */
const SAID: [string, RegExp][] = [
  ["hot-beverage", /coffee|kaffee|café|cafe\b|cortado|espresso|latte|cappuccino|flat white|starbucks/],
  ["teapot", /\btea\b|\btee\b/],
  ["croissant", /breakfast|frühstück|desayuno|brunch|bakery|bäcker|panadería/],
  ["fork-and-knife-with-plate", /uber eats|ubereats|lieferando|deliveroo|wolt|takeaway|takeout|delivery/],
  ["shopping-cart", /grocer|supermarket|supermarkt|einkauf|lebensmittel|lidl|rewe|aldi|edeka|migros|\bcoop\b|tesco|carrefour|penny|netto|kaufland|\bspar\b|whole foods|trader joe|\bmarket\b|\bmarkt\b|supermercado|mercadona|\bcompra\b|\bdia\b/],
  ["bottle-with-popping-cork", /champagne|prosecco|\bsekt\b|celebrat/],
  ["cocktail-glass", /cocktail|cóctel|\bcopas\b|spritz|aperol|\bgin\b|negroni|margarita/],
  ["wine-glass", /\bwine\b|\bwein\b|\bvinos?\b/],
  ["clinking-beer-mugs", /\bbeers\b|drinks|getränke|\bpub\b|\bbar\b|kneipe|biergarten|\bround\b|cervezas|\bcañas\b|\bronda\b/],
  ["beer-mug", /\bbeer\b|\bbier\b|\bpint\b|cerveza|\bcaña\b/],
  ["pizza", /pizza|domino/],
  ["hamburger", /burger|mcdonald|five guys/],
  ["sushi", /sushi/],
  ["steaming-bowl", /ramen|\bpho\b|noodle|nudel|soup|suppe/],
  ["spaghetti", /pasta|spaghetti|italian|italiener/],
  ["burrito", /burrito/],
  ["taco", /taco|mexican/],
  ["stuffed-flatbread", /kebab|kebap|döner|doner|gyros|shawarma/],
  ["curry-rice", /curry|indian|\bthai\b/],
  ["green-salad", /salad|salat/],
  ["ice-cream", /ice cream|gelato|\beis\b/],
  ["birthday-cake", /birthday|geburtstag|\bcake\b|kuchen|torte/],
  ["fork-and-knife-with-plate", /dinner|lunch|restaurant|abendessen|mittagessen|\bessen\b|\bmeal\b|\bfood\b|\beat\b|\bcena\b|comida|almuerzo|\btapas\b|\bmenú\b/],
  ["taxi", /taxi|\buber\b|\bbolt\b|\blyft\b|\bcab\b|free ?now|\bgrab\b/],
  ["fuel-pump", /fuel|\bgas\b|petrol|gasolina|repsol|benzin|diesel|tanken|tankstelle|\bshell\b|\bbp\b|\baral\b|\besso\b/],
  ["p-button", /parking|parken|parkhaus|parkplatz|aparcamiento/],
  ["motorway", /\btoll\b|\bmaut\b|peaje|vignette|highway|autobahn/],
  ["automobile", /\bcar\b|\bauto\b|rental|mietwagen|\bsixt\b|hertz|europcar|carsharing|share now/],
  ["high-speed-train", /train|\btren\b|renfe|\bave\b|\bzug\b|\bbahn\b|\bdb\b|\bsbb\b|öbb|sncf|eurostar|\bice\b|\btgv\b|\brail\b/],
  ["metro", /metro|subway|u-bahn|ubahn|s-bahn|\btube\b|\bbvg\b|\bmvg\b/],
  ["tram", /\btram\b|straßenbahn/],
  ["bus", /\bbus\b|flixbus/],
  ["airplane", /flight|\bflug|plane|vuelo|avión|iberia|vueling|ryanair|easyjet|lufthansa|wizz|eurowings|airline|airport|flughafen/],
  ["ferry", /ferry|fähre|\bboat\b|\bboot\b/],
  ["kick-scooter", /scooter|\blime\b|\btier\b|\bvoi\b/],
  ["bicycle", /\bbike\b|fahrrad|\bvelo\b|cycling|nextbike/],
  ["luggage", /luggage|gepäck|baggage|suitcase|koffer/],
  ["tent", /camping|\bcamp\b|\bzelt\b/],
  ["house", /airbnb|\brent\b|alquiler|\bpiso\b|\bmiete\b|\bflat\b|wohnung|apartment|\bhouse\b|\bhaus\b|deposit|kaution/],
  ["hotel", /hotel|hostel|booking|\broom\b|zimmer|unterkunft/],
  ["bed", /\bnights?\b|übernachtung/],
  ["couch-and-lamp", /ikea|furniture|möbel|\bsofa\b/],
  ["clapper-board", /cinema|\bkino\b|\bcine\b|movie|\bfilm\b|película/],
  ["performing-arts", /theat|\bopera\b|\boper\b|\bshow\b/],
  ["microphone", /concert|konzert|karaoke|\bgig\b/],
  ["headphone", /spotify|\bmusic\b|\bmusik\b/],
  ["ferris-wheel", /\bfair\b|festival|amusement|freizeitpark|kirmes/],
  ["video-game", /\bgames?\b|playstation|nintendo|xbox|\bsteam\b/],
  ["skis", /\bski|lift pass|snowboard/],
  ["soccer-ball", /football|fußball|soccer/],
  ["ticket", /ticket|eintritt|\bentry\b|entradas?\b|museum|museo|\btour\b/],
  ["wrapped-gift", /\bgift\b|geschenk|regalo|\bpresent\b/],
  ["bouquet", /flowers|blumen/],
  ["christmas-tree", /christmas|weihnacht|xmas/],
  ["party-popper", /party|\bfeier\b|new year|silvester/],
  ["light-bulb", /electric|\bstrom\b|\bluz\b|\bpower\b|energy|energie/],
  ["droplet", /\bwater\b|\bwasser\b|\bagua\b/],
  ["fire", /heating|heizung/],
  ["globe-with-meridians", /internet|wifi|wi-fi|\bwlan\b/],
  ["mobile-phone", /phone|\bhandy\b|\bmobile\b|\bsim\b|telekom|vodafone|\bo2\b/],
  ["television", /netflix|\btv\b|disney|streaming|\bhbo\b|rundfunk/],
  ["package", /amazon|parcel|paket|shipping|versand|\bdhl\b|\bpost\b/],
  ["running-shoe", /shoes|schuhe|sneaker/],
  ["shopping-bags", /shopping|clothes|kleidung|\bzara\b|h&m|\bstore\b|\bmall\b|souvenir/],
  ["pill", /pharmacy|apotheke|farmacia|medicine|medikament/],
  ["stethoscope", /doctor|\barzt\b/],
  ["tooth", /dentist|zahnarzt/],
  ["dog-face", /\bdog\b|\bhund\b|\bvet\b|tierarzt/],
  ["cat-face", /\bcat\b|katze/],
  ["baby-bottle", /\bbaby\b|diapers|windeln/],
  ["teddy-bear", /\btoys?\b|spielzeug/],
  ["barber-pole", /haircut|friseur|barber|hairdresser/],
  ["roll-of-paper", /toilet paper|klopapier/],
  ["soap", /drugstore|drogerie|\bdm\b|rossmann|toiletries/],
  ["broom", /cleaning|\bputz|reinigung|cleaner/],
  ["toolbox", /repair|reparatur|\btools?\b|werkzeug|hardware|baumarkt|\bobi\b|hornbach/],
  ["potted-plant", /\bplants?\b|pflanze|garden|garten/],
  ["beach-with-umbrella", /beach|strand|playa|holiday|urlaub|vacation|vacaciones/],
  ["camera", /photo|\bfoto/],
  ["books", /\bbooks?\b|\bbuch\b|bücher/],
  ["cigarette", /cigarette|zigaretten|tobacco|tabak/],
  ["money-bag", /\bcash\b|bargeld|\batm\b|withdraw/],
  ["credit-card", /\bfees?\b|gebühr/],
  ["coin", /\btips?\b|trinkgeld/],
  ["key", /\bkeys?\b|schlüssel|locksmith/],
];

/** The object a description points to: what people say first, then Fluent's own keywords, then a receipt. */
export function objectFor(description: string): string {
  const text = description.toLowerCase().trim();
  if (!text) return DEFAULT_OBJECT;
  const said = SAID.find(([id, words]) => byId.has(id) && words.test(text));
  if (said) return said[0];
  const typed = text.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
  return OBJECTS.find((o) => typed.some((w) => o.words.includes(w) || o.words.includes(w.replace(/s$/, ""))))?.id ?? DEFAULT_OBJECT;
}

/** The object an expense shows: the one chosen for it if this build knows it, else the one its description points to. */
export const objectOf = (expense: { icon?: string; description: string }) => (expense.icon && byId.has(expense.icon) ? expense.icon : objectFor(expense.description));

/** For the picker: everything, or what matches a few typed letters. */
export function searchObjects(query: string): Thing[] {
  const q = query.toLowerCase().trim();
  if (!q) return OBJECTS;
  const said = SAID.filter(([, words]) => words.test(q)).map(([id]) => id);
  return OBJECTS.filter((o) => said.includes(o.id) || o.name.includes(q) || o.words.some((w) => w.startsWith(q)));
}
