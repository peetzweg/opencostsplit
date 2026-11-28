/**
 * What people type for each concept (`objects.concepts.ts`), in English, German and Spanish: everyday
 * words, dishes, kinds of shop, trip words. Shops, chains and services by name are in
 * `objects.brands.ts`. Read by `objects.ts`, which folds case, accents and umlauts and forgives plurals,
 * half-typed words and typos, so one spelling of each word is enough here.
 *
 * Per concept: English, German, Spanish (the split is for whoever edits this; matching doesn't care
 * which language a word is in). Entries are separated by commas and may be several words ("ice cream").
 *
 *   `kino*`   also the start of a German compound: "Kinokarten", "Kinoabend"
 *   `*salat`  also the end of one: "Kartoffelsalat"
 *   `~park*`  only as part of a compound, never on its own: "Parkticket", but not "park"
 *   `ICE`     only when typed in capitals: the train, not the cubes
 *
 * A word belongs to one concept. Where a word means different things to different people ("dia",
 * "night", "table"), it's left out: no picture is better than the wrong one.
 */
export const WORDS: readonly (readonly [id: string, en: string, de: string, es: string])[] = [
  // ---- money ----
  [
    "cash",
    "tip, tips, gratuity, cash, atm, withdraw, withdrawal, savings, piggy bank, budget, prize, bonus, money, jackpot, exchange, currency exchange, pocket money, allowance, loan, borrowed, lent, debt, debts, refund, payback, advance, salary, wages, dollar, dollars, usd, bucks",
    "trinkgeld, bargeld, geldautomat, bankomat, abhebung, abheben, erspartes, spardose, gewinn, geld, wechselstube, geldwechsel, wechselgeld, taschengeld, darlehen, kredit, geliehen, schulden, rückzahlung, erstattung, auslage, auslagen, vorschuss, anzahlung, überweisung, gehalt, lohn",
    "propina, propinas, efectivo, cajero, retirada, ahorros, hucha, presupuesto, premio, dinero, cambio, cambio de divisas, paga, préstamo, prestado, deuda, deudas, reembolso, adelanto, transferencia, sueldo, nómina, dólares, dólar",
  ],
  ["credit-card", "credit card, card", "kreditkarte", "tarjeta, tarjeta de crédito"],
  [
    "bank-fees",
    "fee, fees, bank, bank fee, bank fees, annual fee, service charge, surcharge, interest, overdraft",
    "gebühr, *gebühr, gebühren, *gebühren, bankgebühren, kontoführung, jahresgebühr, servicegebühr, zuschlag, zinsen, dispo",
    "comisión, comisiones, recargo, intereses",
  ],
  ["taxes", "taxes, tax return, tax advisor, accountant", "steuer*, steuern, finanzamt, steuerberater", "impuesto, impuestos, hacienda, gestor, gestoría"],
  ["group-fund", "kitty", "gemeinschaftskasse, haushaltskasse, wg kasse, gruppenkasse, urlaubskasse, reisekasse, kasse", "bote, fondo común, fondo"],
  ["donations", "donation, donations, charity", "spende, spenden", "donación, donativo"],
  [
    "memberships",
    "membership, subscription, dues",
    "mitgliedschaft, mitgliedsbeitrag, beitrag, *beitrag, abo*, abonnement",
    "membresía, suscripción, cuota, cuotas",
  ],
  ["gift-card", "gift card, voucher", "gutschein*", "tarjeta regalo"],

  // ---- eating ----
  [
    "restaurant-meal",
    "dinner, lunch, restaurant, restaurants, meal, meals, food, eat, eating, supper, bistro, diner, canteen, brasserie, tavern, eatery, food court, set menu, tasting menu, cutlery",
    "abendessen, mittagessen, essen*, mittag, mittagstisch, abendbrot, gaststätte, wirtshaus, imbiss, mensa, kantine, restaurantbesuch, essengehen, speisen, verpflegung, besteck",
    "cena, cenas, comida, comidas, almuerzo, restaurante, menú, menú del día, comer, cenar, almorzar, mesón, taberna, asador, chiringuito, cubiertos",
  ],
  ["pizza", "pizza, pizzas, pizzeria, margherita, calzone", "pizza*, *pizza, pizzen", "pizzería"],
  [
    "burgers",
    "burger, burgers, hamburger, cheeseburger, veggieburger, chickenburger, whopper, big mac",
    "burger*, burgerladen",
    "hamburguesa, hamburguesas, hamburguesería",
  ],
  [
    "hot-dogs",
    "hot dog, hotdog, hot dogs, sausage, sausages, frankfurter",
    "bratwurst, currywurst, wurst*, würstchen, wurstbude",
    "salchicha, salchichas, perrito caliente, perritos",
  ],
  ["tacos", "taco, tacos, mexican, nachos, quesadilla, quesadillas, taqueria, fajitas, enchiladas", "mexikaner, mexikanisch", "mexicano, taquería"],
  ["burritos", "burrito, burritos, wrap, wraps", "", ""],
  ["sushi", "sushi, sashimi, maki, nigiri, japanese", "sushi*, japaner, japanisch", "japonés"],
  [
    "noodle-soup",
    "ramen, pho, noodle, noodles, soup, soups, udon, bowl, bowls, vietnamese, chinese, wok, laksa",
    "nudeln, nudel*, suppe, *suppe, suppen, vietnamese, vietnamesisch, chinese, chinesisch, asiate, asiatisch, asia imbiss",
    "sopa, fideos, caldo, chino, vietnamita",
  ],
  [
    "pasta",
    "pasta, spaghetti, italian, lasagne, lasagna, carbonara, bolognese, penne, ravioli, gnocchi, trattoria, osteria, risotto",
    "italiener, italienisch, spätzle, käsespätzle",
    "italiano, espaguetis, macarrones",
  ],
  [
    "curry",
    "curry, indian, thai, tikka, masala, biryani, rice, korma, dal, naan",
    "inder, indisch, reis, thailänder, thailändisch",
    "indio, hindú, arroz, tailandés",
  ],
  ["bento", "bento, lunchbox, lunch box, meal prep, poke, poke bowl, korean, bibimbap", "brotdose, koreaner, koreanisch", "tupper, coreano"],
  [
    "dumplings",
    "dumpling, dumplings, gyoza, dim sum, dimsum, pierogi, momo, momos, wonton, jiaozi, bao",
    "maultaschen, knödel, teigtaschen",
    "empanada, empanadas, empanadillas, croquetas",
  ],
  [
    "kebab",
    "kebab, kebabs, kebap, gyros, gyro, shawarma, pita, lahmacun, souvlaki, turkish, greek",
    "döner*, dürüm, schawarma, türke, türkisch, grieche, griechisch",
    "turco, griego",
  ],
  ["falafel", "falafel, hummus, meatballs, lebanese, mezze", "frikadellen, köfte, libanese, libanesisch", "albóndigas, libanés"],
  [
    "sandwiches",
    "sandwich, sandwiches, panini, deli, snack, snacks, bagel, bagels, toastie",
    "belegte brötchen, stulle, brotzeit, vesper, jause",
    "sándwich, bocadillo, bocadillos, bocata, bocatas, tostada, tostadas, montadito, montaditos, pincho, pinchos, pintxos, merienda",
  ],
  ["fries", "fries, chips, french fries, fish and chips, chippy, crisps", "pommes*, fritten, pommesbude", "patatas fritas, patatas bravas, bravas, patatas"],
  ["salad", "salad, salads, veggie, vegan, vegetarian", "salat*, *salat, salate, vegetarisch", "ensalada, ensaladas, vegano, vegetariano"],
  [
    "shared-cooking",
    "stew, goulash, chili, fondue, hotpot, hot pot, tajine, tagine, casserole, potluck, cooking, egg, eggs, omelette, omelet, cook, cooked, ingredients, recipe",
    "eintopf, gulasch, kochen, kochabend, eier, rührei, spiegelei, omelett, zutaten",
    "guiso, cocido, paella, fabada, puchero, lentejas, potaje, cocinar, huevos, tortilla, tortilla de patatas, ingredientes",
  ],
  ["pancakes", "pancake, pancakes, crepe, crepes, waffle, waffles", "pfannkuchen, waffeln, kaiserschmarrn, crêpes", "tortitas, gofres, crepería"],
  [
    "fried-chicken",
    "chicken, wings, steak, steakhouse, meat, butcher, roast, ribs",
    "hähnchen, hühnchen, hendl, steak*, schnitzel, fleisch*, metzger, metzgerei, braten, haxe",
    "pollo, carne, carnicería, chuletón, costillas",
  ],
  [
    "bakery",
    "bakery, croissant, croissants, pastry, pastries, baker, boulangerie, bread, loaf, sourdough, baguette, baguettes",
    "bäcker, bäckerei, brötchen, semmeln, gebäck, backwaren, brot*, brote",
    "panadería, bollería, cruasán, napolitana, pan, barra de pan, hogaza",
  ],
  ["cheese", "cheese, raclette, cheese board, fromage", "käse*, käseplatte", "queso, quesos"],
  ["popcorn", "popcorn", "", "palomitas"],
  ["doughnuts", "donut, donuts, doughnut, doughnuts, churros", "krapfen", "churrería, rosquillas"],
  ["cookies", "cookie, cookies, biscuit, biscuits", "keks*, kekse, plätzchen", "galleta, galletas"],
  [
    "cake",
    "birthday, bday, cake, cakes, cupcake, cupcakes, muffin, muffins, patisserie, dessert, desserts, cheesecake, brownie, brownies, tiramisu",
    "geburtstag*, kuchen, *kuchen, torte, *torte, torten, konditorei, nachtisch, nachspeise, käsekuchen",
    "cumpleaños, cumple, tarta, tartas, pastel, pasteles, pastelería, postre, postres",
  ],
  [
    "sweets",
    "chocolate, chocolates, candy, sweets, haribo, gummy bears, lollipop, lollies",
    "schokolade*, schoko, schoki, süßigkeiten, süßes, bonbons, gummibärchen, naschen, weingummi, süßkram",
    "bombones, dulces, caramelos, golosinas, chuches, chucherías, gominolas",
  ],
  ["ice-cream", "ice cream, icecream, gelato, frozen yogurt, froyo, sorbet, sundae", "eis*, eiscreme, eisbecher", "helado, helados, heladería"],
  [
    "fruit",
    "apples, fruit, fruits, banana, bananas",
    "apfel*, äpfel, obst*, früchte, banane, bananen",
    "manzana, manzanas, fruta, frutas, frutería, plátano, plátanos",
  ],
  [
    "produce",
    "avocado, avocados, guacamole, guac, carrot, carrots, vegetables, veggies, greengrocer",
    "karotte, karotten, möhren, gemüse*, gemüsekiste",
    "aguacate, aguacates, zanahoria, zanahorias, verdura, verduras, verdulería",
  ],
  ["tapas", "", "", "tapas, tapeo, raciones"],
  ["brunch", "breakfast, brunch", "frühstück*, frühstücken", "desayuno, desayunos"],
  ["barbecue", "bbq, barbecue, grill", "grill*, grillen", "barbacoa, parrilla, parrillada, asado, churrasco"],
  ["picnic", "picnic, basket", "wäscherei, picknick*, korb", "cesta"],
  ["food-delivery", "delivery", "lieferservice, lieferdienst", "a domicilio"],
  ["takeaway", "takeaway, take away, takeout, take out", "", ""],

  // ---- drinking ----
  [
    "coffee",
    "coffee, coffees, cafe, cafes, cortado, espresso, latte, cappuccino, capuccino, flat white, americano, macchiato, mocha, coffeeshop, coffee shop, cafeteria, hot chocolate, cocoa",
    "kaffee*, *kaffee, kaffe, kakao, kaffeetrinken",
    "café, cafés, cafetería, cafecito, café con leche, cacao, cafelito",
  ],
  ["coffee-beans", "", "kaffeebohnen", ""],
  ["tea", "tea, teas, chai, matcha", "tee, tees, teehaus, kräutertee", "infusión, infusiones, tetería"],
  ["bubble-tea", "bubble tea, boba, bubbletea", "", ""],
  [
    "soft-drinks",
    "soda, cola, coke, coca cola, fanta, sprite, lemonade, soft drinks, softdrinks, milkshake, iced tea, club mate",
    "limo, limonade, spezi, schorle, apfelschorle, eistee, mate",
    "refresco, refrescos, batido, batidos, horchata, granizado",
  ],
  ["juice", "juice, juices, smoothie, smoothies", "saft*, *saft, säfte", "zumo, zumos, jugo, jugos"],
  ["water-bottles", "", "mineralwasser, sprudel", ""],
  ["milk", "milk, oat milk, dairy", "milch*, hafermilch", "leche"],
  [
    "beer",
    "beer, pint, pints, lager, ipa, guinness, brewery, sixpack, six pack, craft beer, keg, beers, drinks, drink, pub, pubs, bar, bars, round, rounds, pub crawl, happy hour, taproom, irish pub, sports bar, sportsbar, night out, booze, bevvies",
    "bier*, *bier, pils, helles, weißbier, weizen, radler, kölsch, brauerei, brauhaus, kasten, bierkasten, fass, biere, getränk, getränke*, kneipe*, biergarten, oktoberfest, wiesn, stammtisch, runde, trinken, feierabendbier, saufen, absacker",
    "cerveza, caña, birra, cervecería, tercio, quinto, litrona, cervezas, cañas, ronda, rondas, bebidas, bebida, botellón, birras, bares",
  ],
  [
    "wine",
    "wine, wines, winery, wine tasting, wine bar, vineyard, sangria",
    "wein*, *wein, weine, vinothek, weinprobe, weingut, weinbar, rotwein, weißwein, glühwein",
    "vino, vinos, bodega, tinto, rioja, sangría, cata",
  ],
  [
    "sparkling-wine",
    "cheers, aperitif, aperitivo, apero, vermouth, toast, champagne, prosecco, bubbly",
    "prost, anstoßen, apéro, umtrunk, sektempfang, sekt, champagner, schampus",
    "brindis, vermut, vermú, cava, champán",
  ],
  [
    "cocktails",
    "cocktail, cocktails, spritz, aperol, gin, gin tonic, negroni, margarita, mojito, martini, longdrink, longdrinks, cocktail bar, sky bar, skybar, rooftop bar, pina colada, caipirinha, mai tai, tiki, daiquiri, beach bar",
    "cocktailbar, strandbar",
    "cóctel, cócteles, copas, cubata, cubatas, tragos, coctelería, piña colada",
  ],
  ["spirits", "shots, whisky, whiskey, vodka, rum, tequila, spirits, liquor", "schnaps, wodka, spirituosen, likör, kurze", "chupitos, licor"],

  // ---- shopping ----
  [
    "groceries",
    "groceries, grocery, supermarket, supermarkets, food shopping, grocery shopping, big shop, weekly shop",
    "supermarkt, einkauf*, *einkauf, einkaufen, einkäufe, lebensmittel, biomarkt, wocheneinkauf, großeinkauf, feinkost, getränkemarkt",
    "supermercado, compra, compras, despensa, víveres, abarrotes, la compra",
  ],
  ["market", "farmers market, market", "wochenmarkt, hofladen, markt", "mercado"],
  [
    "shopping",
    "shopping, store, mall, souvenir, souvenirs, shop, outlet, boutique, department store",
    "einkaufszentrum, kaufhaus, andenken, einkaufsbummel, shoppen",
    "tienda, tiendas, centro comercial, recuerdos",
  ],
  [
    "clothes",
    "shirt, shirts, tshirt, t-shirt, jersey, merch, merchandise, hoodie, sweater, jacket, coat, uniform, costume, costumes, dress, skirt, wedding dress, outfit, gown, blouse, suit, tailor, alterations, jeans, pants, trousers, shorts, leggings, levis, chinos, clothes, clothing",
    "trikot, pullover, pulli, jacke*, mantel, kostüm, verkleidung, hemd, kleid*, brautkleid, bluse, dirndl, tracht, anzug, schneider, schneiderei, änderungsschneiderei, hose*, hosen, kleidung, klamotten",
    "camiseta, camisetas, sudadera, chaqueta, abrigo, disfraz, disfraces, camisa, vestido, falda, blusa, traje, sastre, pantalones, pantalón, vaqueros, ropa",
  ],
  [
    "sunglasses",
    "sunglasses, glasses, optician, contact lenses",
    "sonnenbrille*, brille*, optiker, kontaktlinsen",
    "gafas de sol, gafas, óptica, lentes, lentillas",
  ],
  ["drugstore", "drugstore", "drogerie*", "droguería"],
  [
    "cosmetics",
    "makeup, make-up, cosmetics, lipstick, beauty, nails, manicure, pedicure, waxing, perfume, mascara, skincare, skin care, lashes",
    "schminke, kosmetik*, lippenstift, nagelstudio, maniküre, pediküre, parfum, parfüm, kosmetikerin, wimpern",
    "maquillaje, cosméticos, pintalabios, uñas, manicura, pedicura, pestañas, esteticista, perfumería",
  ],
  [
    "toiletries",
    "toiletries, soap, shampoo, shower gel, deodorant, hygiene, tampons, razor, toilet paper, toiletpaper, kitchen roll, paper towels, tissues, napkins, loo roll",
    "seife, duschgel, deo, hygieneartikel, periodenprodukte, rasierer, klopapier, toilettenpapier, küchenrolle, küchenpapier, taschentücher, servietten, klorollen, zewa",
    "jabón, champú, gel de ducha, desodorante, higiene, compresas, maquinilla, cuchillas, papel higiénico, papel de cocina, pañuelos, servilletas",
  ],
  [
    "books",
    "book, books, bookstore, bookshop, library, ebook, ebooks, novel, textbook, textbooks, comic, comics, manga, magazine, magazines, newspaper, reading, tuition, school, uni, university, lessons, workshop, seminar, language course",
    "buch*, bücher, buchhandlung, bibliothek, bücherei, lehrbuch, schulbücher, zeitschrift, zeitschriften, zeitung, lektüre, studiengebühren, semesterbeitrag, schule*, kurs*, kurse, unterricht, nachhilfe, sprachkurs",
    "libro, libros, librería, biblioteca, novela, revista, revistas, periódico, matrícula, colegio, escuela, universidad, curso, cursos, clases",
  ],
  ["school-supplies", "stationery, pens, school supplies", "schreibwaren, stifte, hefte, schulsachen", "papelería, bolígrafos, cuadernos, material escolar"],
  [
    "craft-supplies",
    "scissors, craft, crafts, sewing, fabric, wool, knitting, yarn, hobby, hobbies",
    "schere, basteln, bastelsachen, bastelbedarf, nähen, nähzeug, stoff*, wolle, stricken, garn",
    "tijeras, manualidades, costura, tela, telas, lana",
  ],
  [
    "toys",
    "toy, toys, teddy, plush, kids, children, puzzle, doll, barbie, playground, trampoline, pokemon",
    "spielzeug*, kuscheltier, stofftier, kinder*, spielwaren, puppe, spielplatz, trampolin",
    "juguete, juguetes, peluche, niños, juguetería, rompecabezas, muñeca, parque infantil",
  ],
  [
    "tobacco",
    "cigarette, cigarettes, tobacco, smokes, vape, vapes, hookah, snus, cigars, lighter",
    "zigaretten, zigarette, tabak*, kippen, e-zigarette, shisha*, zigarren, tabakladen, feuerzeug",
    "tabaco, cigarrillos, cigarros, vaper, cachimba, puros, estanco, mechero",
  ],
  [
    "shipping",
    "parcel, parcels, shipping, package, packages, courier, customs, online order",
    "paket*, pakete, versand*, lieferung, zustellung, kurier, päckchen, packstation, retoure, zoll, zollgebühren",
    "paquete, paquetes, envío, envíos, mensajería, mensajero, aduana, aduanas, devolución",
  ],
  ["postage", "postage, stamps, post office", "porto, briefmarken, post*", "sellos"],

  // ---- getting around ----
  ["taxi", "taxi, taxis, cab, cabs, minicab, rideshare", "taxi*, *taxi, taxifahrt", "taxista"],
  [
    "car",
    "car, cars, vehicle, road trip, roadtrip, car insurance",
    "auto*, wagen, pkw, kfz, tüv, mitfahrgelegenheit, kfz versicherung",
    "coche, coches, carro, itv, seguro del coche",
  ],
  [
    "car-rental",
    "rental car, car rental, rent a car, hire car, car hire",
    "mietwagen, leihwagen, autovermietung",
    "alquiler de coche, coche de alquiler, alquiler coche",
  ],
  ["car-share", "carsharing, car sharing", "", ""],
  ["car-wash", "car wash", "waschanlage, autowäsche", "lavado"],
  ["car-repair", "mechanic", "werkstatt", "mecánico, taller mecánico"],
  [
    "fuel",
    "fuel, gas, petrol, diesel, gas station, petrol station, filling up, fill up, refuel",
    "benzin*, tanken, tankstelle, tank*, sprit*, getankt, tankfüllung, volltanken, tanke, betankung",
    "gasolina, gasolinera, gasoil, gasóleo, carburante, nafta, combustible, repostar",
  ],
  ["ev-charging", "charging, ev charging", "ladesäule", "punto de recarga"],
  [
    "parking",
    "parking, parking ticket, car park, parking fine, parking lot, garage, easypark, valet",
    "parken, parkhaus, parkplatz, ~park*, parkgebühr, parkschein, parkuhr, parkgarage, tiefgarage, parkautomat, knöllchen, strafzettel, bußgeld",
    "aparcamiento, garaje, estacionamiento, parquímetro, parquing, párking, multa, zona azul",
  ],
  ["road-tolls", "toll, tolls, highway, motorway, turnpike, vignette", "maut*, autobahn*, pickerl, vignetten", "peaje, peajes, autopista, autovía"],
  ["bus", "bus, buses, bus ticket, coach", "bus*, busse, busfahrt, fernbus", "autobús, autobuses, guagua, colectivo"],
  ["tram", "tram, streetcar, trolley, tramway, cable car", "straßenbahn, bim", "tranvía"],
  ["metro", "metro, subway, tube, underground, public transport, transit", "u-bahn, ubahn, s-bahn, sbahn, öffis, öpnv, nahverkehr", "transporte público"],
  [
    "transit-pass",
    "travelcard, metrocard, oyster, navigo",
    "deutschlandticket, monatskarte, tageskarte, fahrschein, fahrscheine",
    "bonometro, abono transporte",
  ],
  [
    "train-tickets",
    "railway, regional train, train, trains, rail, interrail, eurail, railcard, tgv, night train, sleeper train, train ticket, train tickets, shinkansen",
    "eisenbahn, regionalbahn, regio, bahnhof, gleis, zug*, züge, bahn*, bahncard, bahnticket, zugticket, zugfahrt, fahrkarte, fahrkarten, nachtzug, sparpreis, ICE",
    "ferrocarril, tren, trenes, cercanías, rodalies, billete de tren, AVE",
  ],
  [
    "flights",
    "flight, flights, plane, airline, airport, airfare, plane ticket, plane tickets, layover, boarding, flying, departure, departures",
    "flug*, flüge, flughafen, hinflug, rückflug, fliegen, flugzeug, abflug",
    "vuelo, vuelos, avión, aeropuerto, billete de avión, pasaje, pasajes, volar, despegue",
  ],
  ["flight-baggage", "bag fee, checked bag", "aufgabegepäck", ""],
  ["airport-transfer", "shuttle", "", ""],
  [
    "boat-trip",
    "ship, cruise, cruise ship, boat, boats, boat trip, boat tour, boat rental, water taxi, vaporetto, pedalo, kayak, kayaks, canoe, rafting, sailing, sailboat, yacht, catamaran, charter, skipper, regatta",
    "schiff*, kreuzfahrt, boot, bootsfahrt, bootstour, bootsverleih, tretboot, kajak, kanu, segeln, segelboot, katamaran, segeltörn",
    "crucero, barco, barca, lancha, piragua, vela, velero, catamarán",
  ],
  ["ferry-tickets", "ferry, ferries", "fähre*", "transbordador"],
  [
    "bicycle",
    "bike, bikes, cycling, ebike, bike shop, mountainbike, mtb, bicycle, bicycles",
    "fahrrad*, velo, radtour, radfahren, fahrradladen, lastenrad",
    "bici, bicis, bicicleta, bicicletas",
  ],
  ["bike-share", "citybike, bike rental, rent a bike", "radverleih, leihrad", "bicing"],
  ["kick-scooter", "scooter, scooters, escooter, TIER", "tretroller, e-roller", "patinete, patinetes, patín, monopatín"],
  ["motor-scooter", "vespa, moped", "mofa, motorroller, roller", "ciclomotor, motorino"],
  ["motorcycle", "motorcycle, motorbike, harley, biker", "motorrad*", "moto, motos, motocicleta"],
  [
    "luggage",
    "luggage, baggage, suitcase, backpack, locker, left luggage, travel, passport, visa fee",
    "gepäck*, koffer*, rucksack, handgepäck, schließfach, reise*, reisen, reisepass, visum, städtetrip",
    "equipaje, maleta, maletas, mochila, consigna, viaje, viajes, pasaporte, visado",
  ],
  ["travel-insurance", "travel insurance", "reiseversicherung", "seguro de viaje"],

  // ---- staying ----
  [
    "rent",
    "rent, flat, apartment, house, home, landlord, lodging, accommodation, mortgage, housing, countryside, farm, farm stay, agriturismo",
    "miete*, *miete, mieten, wohnung*, haus*, appartement, zuhause, hausgeld, wg, untermiete, zwischenmiete, vermieter, unterkunft, wohnen, schrebergarten, kleingarten, landhaus, bauernhof",
    "alquiler, piso, casa, apartamento, hogar, casero, alojamiento, vivienda, hipoteca, comunidad, granja, cortijo",
  ],
  [
    "holiday-rental",
    "holiday home, vacation rental, holiday let, cottage, cabin, chalet, villa",
    "ferienwohnung, ferienhaus, fewo, hütte, *hütte, finca",
    "casa rural",
  ],
  [
    "hotel",
    "hotel, hotels, room, rooms, motel, resort, inn, guesthouse, b&b, bed and breakfast, minibar, check in, checkout, room service, nights, bed, mattress, bedding, sleep, pillow, pillows, duvet",
    "hotel*, *hotel, zimmer*, hotelzimmer, pension, gasthaus, gasthof, hotelrechnung, übernachtung*, übernachtungen, nächte, bett*, matratze, bettwäsche, schlafen, kissen",
    "hostal, pensión, parador, habitación, habitaciones, noches, cama, colchón, sábanas, almohada",
  ],
  ["hostel", "hostel, hostels", "jugendherberge, herberge", "albergue"],
  [
    "campground",
    "tent, tents, campsite, camping pitch, camping, camp, campground, campervan, camper, caravan, glamping, campfire, rv",
    "zelt*, zelten, campingplatz, stellplatz, campen, wohnmobil, wohnwagen, lagerfeuer",
    "tienda de campaña, carpa, acampada, autocaravana",
  ],
  ["city-tax", "city tax, tourist tax", "kurtaxe", "tasa turística"],
  ["security-deposit", "deposit", "kaution, mietkaution", "fianza"],
  ["utilities", "utilities, utility, bills", "nebenkosten", "suministros"],
  [
    "electricity",
    "electric, electricity, power, energy, electric bill, power bill, batteries, power bank, powerbank",
    "strom*, energie*, batterien, akku",
    "luz, electricidad, energía, pilas",
  ],
  ["lighting", "light bulb, light bulbs", "glühbirne, glühbirnen", "bombilla, bombillas"],
  [
    "heating",
    "heating, gas bill, firewood, fireplace, propane, charcoal, candles",
    "heizung*, heizkosten, gasrechnung, brennholz, kamin, kaminholz, pellets, heizöl, gasflasche, propan, grillkohle, kohle, briketts, kerzen, feuerholz, fernwärme",
    "calefacción, leña, butano, bombona, carbón, velas",
  ],
  ["water-bill", "water, water bill", "wasser*, *wasser, abwasser", "agua"],
  [
    "internet",
    "internet, wifi, wi-fi, broadband, dsl, fiber, fibre, router, vpn, website, web, domain, hosting",
    "internet*, wlan*, glasfaser, webseite, internetrechnung",
    "fibra, página web, dominio",
  ],
  [
    "mobile-plan",
    "phone, mobile, sim, phone bill, prepaid, top up, top-up, iphone, android, samsung, esim, roaming, data plan, smartphone, phone case, charger, app store, google play",
    "handy*, telefon*, handyvertrag, handyrechnung, aufladen, guthaben, simkarte, datenvolumen, handyhülle, ladekabel",
    "móvil, teléfono, recarga, datos, tarifa, celular, cargador",
  ],
  ["streaming", "streaming", "", ""],
  [
    "television",
    "tv, television, tv licence, tv license, roku, chromecast, fire tv, projector",
    "rundfunk*, rundfunkbeitrag, gez, fernseher, fernsehen, beamer",
    "tele, televisión, proyector",
  ],
  [
    "computers",
    "laptop, computer, pc, monitor, keyboard, mouse, usb, ssd, hard drive, tablet, ipad, tech, electronics",
    "rechner, tastatur, maus, festplatte, technik, elektronik",
    "ordenador, portátil, teclado, ratón, disco duro, electrónica",
  ],
  ["software", "app, apps, software, license, cloud", "lizenz", "licencia"],
  ["printing", "printer, toner, ink", "drucker*, druckerpatronen", "impresora, tinta"],
  ["coworking", "coworking", "", ""],
  [
    "furniture",
    "furniture, sofa, couch, lamp, shelf, chair, chairs, desk, wardrobe, decor, home decor, rug, curtains, interior",
    "möbel*, lampe*, stuhl, stühle, schreibtisch, schrank*, deko*, teppich, vorhänge, einrichtung",
    "muebles, sofá, lámpara, estantería, silla, sillas, escritorio, armario, decoración, alfombra, cortinas",
  ],
  [
    "keys",
    "key, keys, locksmith, lock, padlock, spare key",
    "schlüssel*, *schlüssel, schlüsseldienst, vorhängeschloss",
    "llave, llaves, cerrajero, cerradura, candado",
  ],
  ["moving", "moving, movers, boxes", "umzug*, umzugskartons, kartons", "mudanza, cajas"],
  ["storage", "storage, self storage", "lagerraum, einlagerung", "trastero"],
  [
    "cleaning",
    "cleaning, cleaner, cleaners, cleaning fee, cleaning supplies, bin bags, trash bags, garbage, rubbish, sponge, vacuum, hoover, mop, bleach",
    "~putz*, putzen, putzmittel, putzfrau, putzhilfe, reinigung*, reinigungskraft, endreinigung, müllbeutel, müll*, schwamm, staubsauger",
    "limpieza, limpiar, productos de limpieza, bolsas de basura, basura, esponja, aspiradora, fregona, lejía, limpiadora",
  ],
  ["household-supplies", "household", "haushalt*", ""],
  ["dishwashing", "dish soap", "spülmittel", "lavavajillas"],
  ["laundry", "laundry, laundromat, launderette, detergent", "wäsche, waschsalon, waschen, waschmaschine, waschmittel", "lavandería, colada, detergente"],
  ["dry-cleaning", "dry cleaning", "textilreinigung", "tintorería"],
  [
    "tools",
    "tools, tool, hardware, hardware store, diy, fix, fixing, maintenance, screws, drill, spare part, spare parts, repair, repairs",
    "werkzeug*, baumarkt, heimwerken, mechaniker, wartung, schrauben, bohrmaschine, ersatzteil, ersatzteile, dübel, reparatur*",
    "herramientas, bricolaje, ferretería, arreglo, arreglar, mantenimiento, tornillos, taladro, repuesto, repuestos, recambios, reparación, reparaciones",
  ],
  [
    "home-repairs",
    "hammer, handyman, craftsman, renovation, construction, painter, paint, plumber, electrician, carpenter",
    "handwerker*, renovierung, renovieren, bauarbeiten, umbau, sanierung, maler, farbe*, streichen, klempner, installateur, elektriker, schreiner, tischler, zimmermann",
    "manitas, reforma, reformas, obra, obras, pintor, pintura, fontanero, electricista, carpintero",
  ],
  [
    "plants",
    "plant, plants, garden, gardening, garden centre, garden center, soil, seeds, gardener, lawn, mower, herbs, monstera, cactus, fertilizer",
    "pflanze*, pflanzen, garten*, gartenarbeit, gartencenter, erde, blumenerde, samen, übertopf, gärtnerei, gärtner, rasen*, rasenmäher, hecke, kräuter, balkonpflanzen, zimmerpflanze, zimmerpflanzen, kaktus, baumschule, dünger",
    "planta, plantas, jardín, jardinería, vivero, tierra, semillas, maceta, macetas, jardinero, césped, hierbas",
  ],

  // ---- going out ----
  [
    "event-tickets",
    "ticket, tickets, entry, admission, entrance, castle, palace, cathedral, city pass, citypass, day pass, attraction, attractions, monument, excursion, day trip, tower, viewpoint, raffle, lottery, lotto, wristband",
    "eintritt*, eintrittskarte, eintrittskarten, karten, schloss, kurkarte, sehenswürdigkeit, sehenswürdigkeiten, ausflug, tagesausflug, tagestour, turm, aussichtsplattform, tombola, lose, eurojackpot",
    "entrada, entradas, castillo, palacio, catedral, sagrada familia, alhambra, boleto, boletos, billete, billetes, monumento, excursión, mirador, lotería, rifa, sorteo",
  ],
  ["museum", "museum, museums, exhibition, gallery", "museum*, ausstellung, galerie", "museo, museos, exposición, galería"],
  ["guided-tour", "tour, tours, guided tour, walking tour, free tour, sightseeing", "führung, stadtführung", "visita guiada, visita"],
  ["zoo", "zoo", "tierpark", ""],
  ["aquarium", "aquarium", "", "acuario"],
  [
    "cinema",
    "cinema, movie, movies, film, films, movie night, movie tickets",
    "kino*, film*, filmabend, kinokarten, autokino",
    "cine, cines, película, películas, peli, pelis",
  ],
  [
    "theatre",
    "theater, theatre, opera, show, musical, ballet, cabaret, comedy, stand up, standup, improv, circus, philharmonic, orchestra",
    "theater*, oper, ballett, kabarett, zirkus, varieté, schauspielhaus, staatsoper, philharmonie, orchester",
    "teatro, comedia, circo, espectáculo, función, zarzuela, flamenco, monólogo, obra de teatro",
  ],
  ["concert", "concert, concerts, gig, gigs, live music, recital", "konzert*, konzerte, livemusik, konzertkarten", "concierto, conciertos"],
  ["festival", "festival, festivals", "", ""],
  ["club-entry", "club, clubbing, disco, nightclub, techno, rave", "", "discoteca"],
  ["karaoke", "karaoke", "", ""],
  [
    "theme-park",
    "amusement, theme park, amusement park, funfair, fun fair, rollercoaster, ferris wheel, carnival",
    "freizeitpark, kirmes, jahrmarkt, volksfest, rummel, achterbahn, riesenrad, karneval, fasching, wasen, schützenfest",
    "feria, parque de atracciones, carnaval, feria de abril, atracciones",
  ],
  ["escape-room", "escape room", "", ""],
  [
    "music-gear",
    "guitar, instrument, instruments, music lesson, music lessons, band, rehearsal, strings, piano, drums, violin, ukulele, open mic, singing, podcast, mic, music, headphones, airpods, earbuds, audiobook, playlist",
    "gitarre*, musikunterricht, bandprobe, proberaum, saiten, klavier, schlagzeug, geige, musikschule, mikrofon, musik, kopfhörer, hörbuch",
    "guitarra, instrumento, ensayo, batería, violín, micrófono, música, auriculares, audiolibro, cascos",
  ],
  [
    "video-games",
    "games, gaming, arcade, controller, lan party, esports, video game, video games, videogame",
    "videospiel, videospiele, spielhalle, konsole, zocken",
    "videojuego, videojuegos, recreativos, consola",
  ],
  [
    "board-games",
    "board game, board games, boardgame, boardgames, game night, dice, cards, card game, card games, poker, casino, bet, bets, betting, bingo, tabletop, dnd",
    "brettspiel, brettspiele, spieleabend, würfel, kartenspiel, wette, wetten, spiele, skat, doppelkopf",
    "juego de mesa, juegos de mesa, dados, apuesta, apuestas, cartas, baraja, quiniela",
  ],
  ["bowling", "bowling", "kegeln, kegelbahn, bowlen", "bolos, bolera"],
  ["sports-tickets", "stadium, champions league", "bundesliga, stadion", "estadio, partido, la liga"],
  ["football", "football, soccer, futsal, world cup, five a side, footy", "fußball*, kicker, kicken, bolzen", "fútbol, mundial, eurocopa, cancha, pachanga"],
  ["basketball", "basketball, nba, hoops", "", "baloncesto, básquet"],
  [
    "tennis",
    "tennis, padel, paddle tennis, squash, badminton, racket, ping pong, pingpong, table tennis, pickleball",
    "tennis*, tischtennis, schläger",
    "tenis, pádel, pista de padel, raqueta",
  ],
  [
    "gym",
    "gym, fitness, workout, training, crossfit, yoga, pilates, climbing, bouldering",
    "fitness*, fitnessstudio, klettern, bouldern, boulderhalle, kletterhalle",
    "gimnasio, entrenamiento, escalada, rocódromo",
  ],
  [
    "running-gear",
    "shoes, shoe, sneaker, sneakers, trainers, running, jogging, marathon, half marathon, sports, sport, hiking, hike, boots",
    "schuhe, schuh*, joggen, halbmarathon, sport*, sportverein, sportsachen, stiefel, wandern, wanderung, turnschuhe",
    "zapatos, zapatillas, maratón, carrera, deporte, deportes, botas, senderismo",
  ],
  ["pool", "pool, swimming, water park, aquapark", "schwimmbad, schwimmen, freibad, hallenbad, badesee, erlebnisbad", "piscina, nadar"],
  ["spa", "spa, wellness, sauna, massage, hammam, thermal bath, baths", "therme", "masaje, masajes, balneario"],
  ["ski-passes", "lift pass, skipass, ski pass", "liftkarte, skilift", "forfait"],
  [
    "ski-equipment",
    "ski, skiing, snowboard, ski rental, ski hire, apres ski, piste, sledding, snow, ski school",
    "ski*, skifahren, snowboard*, skiverleih, rodeln, schlitten, langlauf, skikurs",
    "esquí, esquiar, trineo",
  ],
  [
    "beach-rental",
    "beach, holiday, holidays, vacation, sunbed, sunbeds, parasol, sunscreen, beach club, seaside, getaway, weekend away, snorkel, snorkeling, diving, surf, surfing, surfboard, kitesurf, windsurf, all inclusive",
    "strand*, urlaub*, *urlaub, liege, liegen, strandkorb, sonnenschirm, sonnencreme, ferien*, kurzurlaub, schnorcheln, tauchen, surfen, surfkurs, pauschalreise",
    "playa, vacaciones, hamaca, hamacas, tumbona, tumbonas, sombrilla, crema solar, protector solar, escapada, semana santa, buceo",
  ],
  [
    "photography",
    "photo, photos, camera, photographer, photo booth, photobooth, prints, photo book, passport photos, lens, drone, video, videos, film developing, tripod, photoshoot",
    "foto*, fotos, kamera*, fotograf, fotobox, abzüge, fotobuch, passfotos, objektiv, drohne, filmentwicklung, stativ",
    "cámara, fotógrafo, fotomatón, álbum de fotos, fotos carnet, dron, vídeo, revelado, trípode, sesión de fotos",
  ],

  // ---- occasions ----
  [
    "gifts",
    "gift, gifts, present, presents, secret santa, wedding gift, wrapping",
    "geschenk*, *geschenk, geschenke, wichteln, mitbringsel, gastgeschenk, geschenkpapier",
    "regalo, regalos, amigo invisible, amigo secreto, obsequio",
  ],
  [
    "party-supplies",
    "balloon, balloons, decorations, helium, kids party, party, parties, new year, new years, celebration, celebrate, bachelor party, bachelorette, stag do, hen do, hen party, anniversary, housewarming, farewell, graduation, fireworks, confetti, baby shower, afterwork, after work, surprise",
    "luftballon, luftballons, dekoration, kindergeburtstag, party*, *party, feier*, *feier, silvester*, feiern, jga, junggesellenabschied, jubiläum, einweihung, einweihungsparty, abschied, abschiedsfeier, abiball, abifeier, feuerwerk, böller, konfetti, taufe, konfirmation, firmung, sommerfest, betriebsfeier, überraschung",
    "globo, globos, decoraciones, fiesta, fiestas, nochevieja, año nuevo, celebración, celebrar, despedida, despedida de soltero, despedida de soltera, aniversario, graduación, fuegos artificiales, petardos, bautizo, comunión, verbena, cotillón, sorpresa",
  ],
  ["wedding", "wedding", "hochzeit*, polterabend", "boda"],
  [
    "flowers",
    "flowers, flower, bouquet, florist, roses, tulips, wreath, funeral",
    "blumen*, blumenstrauß, strauß, blumenladen, rosen, tulpen, fleurop, kranz, beerdigung, trauerfeier",
    "flores, ramo, florista, floristería, rosas",
  ],
  [
    "christmas",
    "christmas, xmas, christmas market, advent",
    "weihnacht*, weihnachten, weinachten, weihnachtsmarkt, advent*, adventskalender, nikolaus, christbaum, tannenbaum, weihnachtsbaum, weihnachtsfeier, lebkuchen, stollen",
    "navidad, árbol de navidad, nochebuena, reyes, reyes magos, navideño, navideña, cesta de navidad, turrón, mercadillo navideño",
  ],

  // ---- health and care ----
  [
    "pharmacy",
    "pharmacy, medicine, medication, pills, ibuprofen, paracetamol, aspirin, prescription, vitamins, supplements, antibiotics, band-aid, plasters, covid test, masks, first aid",
    "apotheke*, medikament, medikamente, tabletten, pille, rezeptgebühr, vitamine, antibiotika, medizin, pflaster, coronatest, schnelltest, masken, ffp2, erste hilfe",
    "farmacia, medicina, medicinas, medicamento, medicamentos, pastillas, aspirina, vitaminas, antibióticos, tiritas, mascarillas, botiquín",
  ],
  [
    "medical-visit",
    "doctor, doctors, doc, gp, physician, checkup, check-up, physio, physiotherapy, therapy, therapist, psychologist, health, health insurance, vaccination, osteopath, chiropractor, dermatologist",
    "arzt*, *arzt, ärztin, hausarzt, kinderarzt, praxis, arztpraxis, physiotherapie, therapie, psychologe, gesundheit, krankenkasse, krankenversicherung, impfung, osteopathie, heilpraktiker, frauenarzt, orthopäde",
    "médico, médica, consulta, fisio, fisioterapia, fisioterapeuta, terapia, psicólogo, psicóloga, seguro médico, vacuna, ginecólogo, pediatra",
  ],
  [
    "dentist",
    "dentist, dental, teeth, tooth, toothpaste, toothbrush, orthodontist, braces, hygienist",
    "zahnarzt*, zahn*, zähne, zahnpasta, zahnbürste, zahnreinigung, kieferorthopäde, zahnspange, zahnersatz",
    "dentista, pasta de dientes, cepillo de dientes, ortodoncia, brackets, muelas, empaste",
  ],
  [
    "hospital",
    "hospital, clinic, emergency, ambulance, surgery, operation, rehab",
    "krankenhaus, klinik*, notaufnahme, notfall, krankenwagen, uniklinik, reha",
    "clínica, urgencias, ambulancia, cirugía, operación, sanatorio",
  ],
  [
    "haircut",
    "haircut, barber, hairdresser, hair, hair salon, barbershop, barber shop, coiffeur",
    "friseur*, frisör, haarschnitt, haare, strähnchen",
    "peluquería, peluquero, peluquera, corte de pelo, barbero, barbería, pelo, mechas",
  ],
  [
    "dog-care",
    "dog, dogs, puppy, dog walker, leash, pet, pets, pet shop, kennel, dog sitter, pet sitter",
    "hund*, hunde, welpe, hundesitter, hundeschule, gassi, leine, haustier, haustiere, zoohandlung, hundesteuer, tierheim",
    "perro, perros, cachorro, correa, mascota, mascotas, guardería canina, peluquería canina",
  ],
  ["cat-care", "cat, cats, kitten, litter", "katze*, katzen, kätzchen, katzenstreu, kratzbaum", "gato, gatos, gatito, arena para gatos"],
  ["pet-food", "dog food, pet food, cat food", "hundefutter, tierfutter, futter*, katzenfutter", "pienso"],
  ["vet", "vet, vets", "tierarzt", "veterinario, veterinaria"],
  [
    "baby-supplies",
    "baby, diapers, nappies, baby food, stroller, pram, buggy, crib, pacifier",
    "baby*, windeln, babynahrung, kinderwagen, kinderbett, wickeln, schnuller",
    "bebé, pañales, cochecito, cuna, chupete",
  ],
  ["childcare", "babysitter, daycare, nursery, nanny", "kita*, kindergarten, tagesmutter, krippe", "guardería, niñera, canguro"],
];

/**
 * Words that look like one of the above, half-typed or misspelt, and aren't: left alone, so they keep
 * the neutral picture. Small on purpose; the tests hold the cases that put each one here.
 */
export const NOT_THESE =
  "business, eisen, rente, renten, feierabend, schwein, schweine, automat, automaten, automatic, automatisch, trail, launch, bench, past, part, parts, story, stories, waiter, paste, the, and, for, with, from, mit, bei, von, und, der, die, das, den, dem, ein, eine, con, para, por, del, los, las, una, uno, que, mark, marc, marco, ben, tom, tim, max, sam, kim, jan, pia, mia, lea, eva, ana, anna, paul, lars, karl, hans, hanna, hannah, rosa, clara, marta, martha, martin, martina, marie, maria, marina, karen, karin, peter, petra, phil, philip, philipp, carl, carlos, carla, carmen, pablo, pedro, paula, laura, lara, lena, leon, luis, luisa, lukas, lucas, felix, franz, frank, fran, steve, steven, stefan, stella, sara, sarah, sandra, simon, sofia, sophie, hugo, bruno, mario, diego, elena, emma, emil, emily, chris, tina, nina, nico, nora, lisa, linda, alex, alba, toni, tony, jorge, javier, julia, julian, jonas, jakob, jacob, james, john, josef, jose, juan, david, daniel, dani, moritz, marcel, florian, flo, fabian, tobias, tobi, basti, bastian, kathi, katrin, kate, katja, katia, andi, andre, andrea, andreas, hello, thanks, danke, gracias, test, misc, other, stuff, things, various, sonstiges, diverses, varios, otros, share, split, half, rest, total, polo, bob, night, table, ride, trip, mas, sal";

/** The same, for words that only collide once their umlaut is folded away: "Bär" is not a bar. */
export const NOT_THESE_AS_WRITTEN = "bürger, bürgeramt, bürgerbüro, bär, bären, für, tür";
