/**
 * What people type for each picture, in English, German and Spanish: everyday words, dishes, shops and
 * brands, trip words. Read by `objects.ts`, which folds case, accents and umlauts and forgives plurals,
 * half-typed words and typos, so one spelling of each word is enough here.
 *
 * Per picture: English, German, Spanish (the split is for whoever edits this; matching doesn't care
 * which language a word is in). Entries are separated by commas and may be several words ("ice cream").
 *
 *   `kino*`   also the start of a German compound: "Kinokarten", "Kinoabend"
 *   `*salat`  also the end of one: "Kartoffelsalat"
 *   `~park*`  only as part of a compound, never on its own: "Parkticket", but not "park"
 *   `ICE`     only when typed in capitals: the train, not the cubes
 *
 * A word belongs to one picture. Where a word means different things to different people ("dia",
 * "night", "table"), it's left out: no picture is better than the wrong one.
 */
export const WORDS: readonly (readonly [id: string, en: string, de: string, es: string])[] = [
  // ---- money ----
  ["coin", "tip, tips, gratuity", "trinkgeld", "propina, propinas"],
  [
    "money-bag",
    "cash, atm, withdraw, withdrawal, savings, piggy bank, budget, prize, bonus, money, jackpot",
    "bargeld, geldautomat, bankomat, abhebung, abheben, erspartes, spardose, gewinn, geld",
    "efectivo, cajero, retirada, ahorros, hucha, presupuesto, premio, dinero",
  ],
  [
    "euro-banknote",
    "exchange, currency exchange, kitty, pocket money, allowance, loan, borrowed, lent, debt, debts, refund, payback, advance, paypal, venmo, revolut, wise, salary, wages, taxes, tax return, tax advisor, accountant",
    "wechselstube, geldwechsel, wechselgeld, gemeinschaftskasse, haushaltskasse, wg kasse, gruppenkasse, urlaubskasse, reisekasse, kasse, taschengeld, darlehen, kredit, geliehen, schulden, rückzahlung, erstattung, auslage, auslagen, vorschuss, anzahlung, überweisung, twint, gehalt, lohn, steuer*, steuern, finanzamt, steuerberater",
    "cambio, cambio de divisas, bote, fondo común, fondo, paga, préstamo, prestado, deuda, deudas, reembolso, adelanto, transferencia, bizum, sueldo, nómina, impuesto, impuestos, hacienda, gestor, gestoría",
  ],
  ["dollar-banknote", "dollar, dollars, usd, bucks", "", "dólares, dólar"],
  [
    "credit-card",
    "fee, fees, bank, bank fee, bank fees, credit card, card, annual fee, service charge, surcharge, interest, amex, mastercard, overdraft, membership, subscription, dues",
    "gebühr, *gebühr, gebühren, *gebühren, bankgebühren, kontoführung, kreditkarte, jahresgebühr, servicegebühr, zuschlag, zinsen, n26, dispo, mitgliedschaft, mitgliedsbeitrag, beitrag, *beitrag, abo*, abonnement",
    "comisión, comisiones, tarjeta, tarjeta de crédito, cuota, cuotas, recargo, intereses, membresía, suscripción",
  ],

  // ---- eating ----
  [
    "fork-and-knife-with-plate",
    "dinner, lunch, restaurant, restaurants, meal, meals, food, eat, eating, supper, takeaway, take away, takeout, take out, delivery, uber eats, ubereats, lieferando, deliveroo, wolt, just eat, glovo, doordash, grubhub, bistro, diner, canteen, brasserie, tavern, eatery, food court, set menu, tasting menu",
    "abendessen, mittagessen, essen*, mittag, mittagstisch, abendbrot, lieferservice, lieferdienst, gaststätte, wirtshaus, imbiss, mensa, kantine, restaurantbesuch, essengehen, speisen, verpflegung",
    "cena, cenas, comida, comidas, almuerzo, restaurante, tapas, tapeo, menú, menú del día, comer, cenar, almorzar, a domicilio, raciones, mesón, taberna, asador, chiringuito",
  ],
  ["fork-and-knife", "cutlery", "besteck", "cubiertos"],
  ["pizza", "pizza, pizzas, pizzeria, dominos, domino, pizza hut, margherita, calzone", "pizza*, *pizza, pizzen", "pizzería"],
  [
    "hamburger",
    "burger, burgers, hamburger, cheeseburger, veggieburger, chickenburger, mcdonalds, mcdonald, mcdo, burger king, five guys, whopper, big mac, shake shack, in n out",
    "burger*, mäcces, mcdonald's, burgerladen",
    "hamburguesa, hamburguesas, hamburguesería",
  ],
  ["hot-dog", "hot dog, hotdog, hot dogs, sausage, sausages, frankfurter", "bratwurst, currywurst, wurst*, würstchen, wurstbude", "salchicha, salchichas, perrito caliente, perritos"],
  ["taco", "taco, tacos, mexican, nachos, quesadilla, quesadillas, taqueria, fajitas, enchiladas", "mexikaner, mexikanisch", "mexicano, taquería"],
  ["burrito", "burrito, burritos, wrap, wraps, chipotle", "", ""],
  ["sushi", "sushi, sashimi, maki, nigiri, japanese", "sushi*, japaner, japanisch", "japonés"],
  [
    "steaming-bowl",
    "ramen, pho, noodle, noodles, soup, soups, udon, bowl, bowls, vietnamese, chinese, wok, laksa",
    "nudeln, nudel*, suppe, *suppe, suppen, vietnamese, vietnamesisch, chinese, chinesisch, asiate, asiatisch, asia imbiss",
    "sopa, fideos, caldo, chino, vietnamita",
  ],
  [
    "spaghetti",
    "pasta, spaghetti, italian, lasagne, lasagna, carbonara, bolognese, penne, ravioli, gnocchi, trattoria, osteria, risotto",
    "italiener, italienisch, spätzle, käsespätzle",
    "italiano, espaguetis, macarrones",
  ],
  ["curry-rice", "curry, indian, thai, tikka, masala, biryani, rice, korma, dal, naan", "inder, indisch, reis, thailänder, thailändisch", "indio, hindú, arroz, tailandés"],
  ["bento-box", "bento, lunchbox, lunch box, meal prep, poke, poke bowl, korean, bibimbap", "brotdose, koreaner, koreanisch", "tupper, coreano"],
  ["dumpling", "dumpling, dumplings, gyoza, dim sum, dimsum, pierogi, momo, momos, wonton, jiaozi, bao", "maultaschen, knödel, teigtaschen", "empanada, empanadas, empanadillas, croquetas"],
  ["stuffed-flatbread", "kebab, kebabs, kebap, gyros, gyro, shawarma, pita, lahmacun, souvlaki, turkish, greek", "döner*, dürüm, schawarma, türke, türkisch, grieche, griechisch", "turco, griego"],
  ["falafel", "falafel, hummus, meatballs, lebanese, mezze", "frikadellen, köfte, libanese, libanesisch", "albóndigas, libanés"],
  ["sandwich", "sandwich, sandwiches, panini, deli, snack, snacks, bagel, bagels, toastie", "belegte brötchen, stulle, brotzeit, vesper, jause", "sándwich, bocadillo, bocadillos, bocata, bocatas, tostada, tostadas, montadito, montaditos, pincho, pinchos, pintxos, merienda"],
  ["french-fries", "fries, chips, french fries, fish and chips, chippy, crisps", "pommes*, fritten, pommesbude", "patatas fritas, patatas bravas, bravas, patatas"],
  ["green-salad", "salad, salads, veggie, vegan, vegetarian", "salat*, *salat, salate, vegetarisch", "ensalada, ensaladas, vegano, vegetariano"],
  ["pot-of-food", "stew, goulash, chili, fondue, hotpot, hot pot, tajine, tagine, casserole, potluck", "eintopf, gulasch", "guiso, cocido, paella, fabada, puchero, lentejas, potaje"],
  ["cooking", "cooking, egg, eggs, omelette, omelet, cook, cooked, ingredients, recipe", "kochen, kochabend, eier, rührei, spiegelei, omelett, zutaten", "cocinar, huevos, tortilla, tortilla de patatas, ingredientes"],
  ["pancakes", "pancake, pancakes, crepe, crepes, waffle, waffles", "pfannkuchen, waffeln, kaiserschmarrn, crêpes", "tortitas, gofres, crepería"],
  [
    "poultry-leg",
    "chicken, wings, kfc, bbq, barbecue, grill, steak, steakhouse, meat, butcher, nandos, roast, ribs",
    "hähnchen, hühnchen, hendl, grill*, grillen, steak*, schnitzel, fleisch*, metzger, metzgerei, braten, haxe",
    "pollo, barbacoa, asado, parrilla, parrillada, carne, carnicería, chuletón, churrasco, costillas",
  ],
  [
    "croissant",
    "breakfast, brunch, bakery, croissant, croissants, pastry, pastries, baker, boulangerie",
    "frühstück*, frühstücken, bäcker, bäckerei, brötchen, semmeln, gebäck, backwaren",
    "desayuno, desayunos, panadería, bollería, cruasán, napolitana",
  ],
  ["bread", "bread, loaf, sourdough", "brot*, brote", "pan, barra de pan, hogaza"],
  ["baguette-bread", "baguette, baguettes", "", ""],
  ["cheese-wedge", "cheese, raclette, cheese board, fromage", "käse*, käseplatte", "queso, quesos"],
  ["popcorn", "popcorn", "", "palomitas"],
  ["doughnut", "donut, donuts, doughnut, doughnuts, dunkin, churros", "krapfen", "churrería, rosquillas"],
  ["cookie", "cookie, cookies, biscuit, biscuits", "keks*, kekse, plätzchen", "galleta, galletas"],
  [
    "birthday-cake",
    "birthday, bday, cake, cakes, cupcake, cupcakes, muffin, muffins, patisserie, dessert, desserts, cheesecake, brownie, brownies, tiramisu",
    "geburtstag*, kuchen, *kuchen, torte, *torte, torten, konditorei, nachtisch, nachspeise, käsekuchen",
    "cumpleaños, cumple, tarta, tartas, pastel, pasteles, pastelería, postre, postres",
  ],
  ["chocolate-bar", "chocolate, chocolates", "schokolade*, schoko, schoki", "bombones"],
  ["candy", "candy, sweets, haribo, gummy bears, lollipop, lollies", "süßigkeiten, süßes, bonbons, gummibärchen, naschen, weingummi, süßkram", "dulces, caramelos, golosinas, chuches, chucherías, gominolas"],
  ["ice-cream", "ice cream, icecream, gelato, frozen yogurt, froyo, sorbet, sundae", "eis*, eiscreme, eisbecher", "helado, helados, heladería"],
  ["red-apple", "apples, fruit, fruits", "apfel*, äpfel, obst*, früchte", "manzana, manzanas, fruta, frutas, frutería"],
  ["banana", "banana, bananas", "banane, bananen", "plátano, plátanos"],
  ["avocado", "avocado, avocados, guacamole, guac", "", "aguacate, aguacates"],
  ["carrot", "carrot, carrots, vegetables, veggies, farmers market, greengrocer", "karotte, karotten, möhren, gemüse*, wochenmarkt, gemüsekiste, hofladen", "zanahoria, zanahorias, verdura, verduras, verdulería"],

  // ---- drinking ----
  [
    "hot-beverage",
    "coffee, coffees, cafe, cafes, cortado, espresso, latte, cappuccino, capuccino, flat white, starbucks, americano, macchiato, mocha, coffeeshop, coffee shop, cafeteria, nespresso, hot chocolate, cocoa, costa coffee",
    "kaffee*, *kaffee, kaffe, kaffeebohnen, tchibo, kakao, kaffeetrinken",
    "café, cafés, cafetería, cafecito, café con leche, cacao, cafelito",
  ],
  ["teapot", "tea, teas, chai, matcha", "tee, tees, teehaus, kräutertee", "infusión, infusiones, tetería"],
  ["bubble-tea", "bubble tea, boba, bubbletea", "", ""],
  [
    "cup-with-straw",
    "juice, juices, soda, cola, coke, coca cola, fanta, sprite, lemonade, smoothie, smoothies, soft drinks, softdrinks, milkshake, iced tea, club mate",
    "saft*, *saft, säfte, limo, limonade, spezi, schorle, apfelschorle, eistee, mate",
    "zumo, zumos, jugo, jugos, refresco, refrescos, batido, batidos, horchata, granizado",
  ],
  ["glass-of-milk", "milk, oat milk, dairy", "milch*, hafermilch", "leche"],
  [
    "beer-mug",
    "beer, pint, pints, lager, ipa, guinness, brewery, sixpack, six pack, craft beer, keg",
    "bier*, *bier, pils, helles, weißbier, weizen, radler, kölsch, brauerei, brauhaus, kasten, bierkasten, fass",
    "cerveza, caña, birra, cervecería, tercio, quinto, litrona",
  ],
  [
    "clinking-beer-mugs",
    "beers, drinks, drink, pub, pubs, bar, bars, round, rounds, pub crawl, happy hour, taproom, irish pub, sports bar, sportsbar, night out, booze, bevvies",
    "biere, getränk, getränke*, kneipe*, biergarten, oktoberfest, wiesn, stammtisch, runde, trinken, feierabendbier, saufen, absacker",
    "cervezas, cañas, ronda, rondas, bebidas, bebida, botellón, birras, bares",
  ],
  ["wine-glass", "wine, wines, winery, wine tasting, wine bar, vineyard, sangria", "wein*, *wein, weine, vinothek, weinprobe, weingut, weinbar, rotwein, weißwein, glühwein", "vino, vinos, bodega, tinto, rioja, sangría, cata"],
  ["clinking-glasses", "cheers, aperitif, aperitivo, apero, vermouth, toast", "prost, anstoßen, apéro, umtrunk, sektempfang", "brindis, vermut, vermú"],
  [
    "cocktail-glass",
    "cocktail, cocktails, spritz, aperol, gin, gin tonic, negroni, margarita, mojito, martini, longdrink, longdrinks, cocktail bar, shots, whisky, whiskey, vodka, rum, tequila, spirits, liquor, sky bar, skybar, rooftop bar",
    "cocktailbar, schnaps, wodka, spirituosen, likör, kurze",
    "cóctel, cócteles, copas, chupitos, licor, cubata, cubatas, tragos, coctelería",
  ],
  ["tropical-drink", "pina colada, caipirinha, mai tai, tiki, daiquiri, beach bar", "strandbar", "piña colada"],
  ["bottle-with-popping-cork", "champagne, prosecco, bubbly", "sekt, champagner, schampus", "cava, champán"],

  // ---- shopping ----
  [
    "shopping-cart",
    "groceries, grocery, supermarket, supermarkets, market, lidl, aldi, tesco, carrefour, whole foods, trader joes, trader joe, sainsburys, asda, waitrose, walmart, costco, kroger, safeway, albert heijn, jumbo, morrisons, food shopping, grocery shopping, big shop, weekly shop, auchan, monoprix, intermarche",
    "supermarkt, einkauf*, *einkauf, einkaufen, einkäufe, lebensmittel, rewe, edeka, migros, coop, penny, netto, kaufland, spar, billa, hofer, denner, denns, alnatura, biomarkt, tegut, markt, wocheneinkauf, großeinkauf, feinkost, getränkemarkt",
    "supermercado, mercadona, compra, compras, mercado, eroski, alcampo, consum, hipercor, bonpreu, condis, despensa, víveres, abarrotes, la compra",
  ],
  [
    "shopping-bags",
    "shopping, clothes, clothing, zara, h&m, store, mall, souvenir, souvenirs, shop, primark, uniqlo, outlet, boutique, department store, decathlon, tk maxx, zalando, asos, shein, vinted",
    "kleidung, klamotten, einkaufszentrum, kaufhaus, andenken, einkaufsbummel, shoppen",
    "tienda, tiendas, ropa, el corte inglés, corte inglés, centro comercial, recuerdos",
  ],
  ["basket", "picnic, basket, laundry, laundromat, launderette, dry cleaning, detergent", "picknick*, korb, wäsche, wäscherei, waschsalon, waschen, waschmaschine, waschmittel, textilreinigung", "cesta, lavandería, colada, tintorería, detergente"],
  ["package", "amazon, parcel, parcels, shipping, dhl, package, packages, postage, stamps, hermes, UPS, fedex, dpd, gls, royal mail, usps, post office, courier, customs, aliexpress, ebay, etsy, temu, online order, moving, movers, boxes, storage, self storage", "paket*, pakete, versand*, post*, porto, briefmarken, lieferung, zustellung, kurier, päckchen, packstation, retoure, zoll, zollgebühren, kleinanzeigen, umzug*, umzugskartons, kartons, lagerraum, einlagerung", "paquete, paquetes, envío, envíos, correos, sellos, seur, mrw, mensajería, mensajero, aduana, aduanas, wallapop, mudanza, cajas, trastero, devolución"],

  // ---- getting around ----
  ["taxi", "taxi, taxis, uber, bolt, lyft, cab, cabs, free now, freenow, grab, cabify, minicab, didi, rideshare, heetch", "taxi*, *taxi, taxifahrt, mytaxi", "taxista"],
  [
    "automobile",
    "car, cars, rental car, car rental, rent a car, hire car, car hire, sixt, hertz, europcar, avis, carsharing, car sharing, share now, sharenow, car wash, vehicle, blablacar, turo, getaround, zipcar, road trip, roadtrip, tesla, car insurance",
    "auto*, mietwagen, leihwagen, waschanlage, autowäsche, wagen, pkw, kfz, tüv, autovermietung, mitfahrgelegenheit, kfz versicherung",
    "coche, coches, alquiler de coche, coche de alquiler, alquiler coche, carro, lavado, itv, seguro del coche",
  ],
  [
    "fuel-pump",
    "fuel, gas, petrol, diesel, shell, BP, esso, gas station, petrol station, texaco, chevron, exxon, filling up, fill up, refuel",
    "benzin*, tanken, tankstelle, tank*, sprit*, aral, omv, getankt, tankfüllung, volltanken, tanke, betankung",
    "gasolina, gasolinera, repsol, gasoil, gasóleo, cepsa, galp, carburante, nafta, combustible, repostar",
  ],
  ["bus", "bus, buses, flixbus, bus ticket, coach, megabus, greyhound, shuttle, national express, blablabus", "bus*, busse, busfahrt, fernbus", "autobús, autobuses, alsa, guagua, colectivo"],
  ["tram", "tram, streetcar, trolley, tramway, cable car", "straßenbahn, bim", "tranvía"],
  [
    "metro",
    "metro, subway, tube, underground, oyster, tfl, mta, metrocard, public transport, transit, travelcard, navigo",
    "u-bahn, ubahn, s-bahn, sbahn, bvg, mvg, hvv, vbb, kvb, rmv, vvs, öffis, öpnv, nahverkehr, deutschlandticket, monatskarte, tageskarte, wiener linien, fahrschein, fahrscheine",
    "bonometro, abono transporte, tmb, transporte público",
  ],
  ["train", "railway, regional train, amtrak, sncf, trenitalia", "eisenbahn, regionalbahn, regio, bahnhof, gleis, db, sbb, öbb, deutsche bahn", "ferrocarril, renfe"],
  [
    "high-speed-train",
    "train, trains, rail, eurostar, interrail, eurail, railcard, lner, thalys, tgv, italo, night train, sleeper train, train ticket, train tickets, shinkansen",
    "zug*, züge, bahn*, bahncard, bahnticket, zugticket, zugfahrt, fahrkarte, fahrkarten, nachtzug, sparpreis, flixtrain, railjet, westbahn, ICE",
    "tren, trenes, cercanías, rodalies, ouigo, iryo, avlo, billete de tren, AVE",
  ],
  [
    "airplane",
    "flight, flights, plane, airline, airport, ryanair, easyjet, lufthansa, wizz, wizzair, eurowings, klm, air france, british airways, condor, transavia, emirates, qatar airways, turkish airlines, jetblue, airfare, plane ticket, plane tickets, skyscanner, aer lingus, layover, boarding, flying",
    "flug*, flüge, flughafen, hinflug, rückflug, fliegen, flugzeug, tuifly",
    "vuelo, vuelos, avión, iberia, vueling, volotea, air europa, aeropuerto, billete de avión, pasaje, pasajes, volar, binter, latam, avianca, aeromexico",
  ],
  ["airplane-departure", "departure, departures", "abflug", "despegue"],
  ["ship", "ship, cruise, cruise ship", "schiff*, kreuzfahrt, aida", "crucero, barco"],
  ["ferry", "ferry, ferries, boat, boats, boat trip, boat tour, boat rental, water taxi, vaporetto, pedalo, kayak, kayaks, canoe, rafting", "fähre*, boot, bootsfahrt, bootstour, bootsverleih, tretboot, kajak, kanu", "barca, lancha, transbordador, balearia, piragua"],
  ["sailboat", "sailing, sailboat, yacht, catamaran, charter, skipper, regatta", "segeln, segelboot, katamaran, segeltörn", "vela, velero, catamarán"],
  ["bicycle", "bike, bikes, cycling, nextbike, ebike, citybike, bike rental, bike shop, mountainbike, mtb, bicycle, bicycles, swapfiets, rent a bike", "fahrrad*, velo, radtour, radverleih, radfahren, leihrad, fahrradladen, lastenrad", "bici, bicis, bicicleta, bicicletas, bicing"],
  ["kick-scooter", "scooter, scooters, escooter, voi, dott, TIER", "tretroller, e-roller", "patinete, patinetes, patín, monopatín"],
  ["motor-scooter", "vespa, moped, emmy, cooltra", "mofa, motorroller, roller", "ciclomotor, motorino, yego, acciona"],
  ["motorcycle", "motorcycle, motorbike, harley, biker", "motorrad*", "moto, motos, motocicleta"],
  [
    "p-button",
    "parking, parking ticket, car park, parking fine, parking lot, garage, easypark, valet",
    "parken, parkhaus, parkplatz, ~park*, parkgebühr, parkschein, parkuhr, parkgarage, tiefgarage, parkautomat, knöllchen, strafzettel, bußgeld",
    "aparcamiento, garaje, estacionamiento, parquímetro, parquing, párking, multa, zona azul",
  ],
  ["motorway", "toll, tolls, highway, motorway, turnpike, vignette", "maut*, autobahn*, pickerl, vignetten", "peaje, peajes, autopista, autovía"],
  ["luggage", "luggage, baggage, suitcase, bag fee, checked bag, backpack, locker, left luggage, travel, travel insurance, passport, visa fee", "gepäck*, koffer*, rucksack, handgepäck, aufgabegepäck, schließfach, reise*, reisen, reisepass, visum, reiseversicherung, städtetrip", "equipaje, maleta, maletas, mochila, consigna, viaje, viajes, pasaporte, visado, seguro de viaje"],

  // ---- staying ----
  [
    "house",
    "airbnb, rent, flat, apartment, house, deposit, vrbo, home, cottage, cabin, chalet, villa, landlord, lodging, accommodation, holiday home, vacation rental, holiday let, bnb, homeaway, mortgage, housing",
    "miete*, *miete, mieten, wohnung*, haus*, kaution, mietkaution, ferienwohnung, ferienhaus, fewo, appartement, zuhause, hütte, *hütte, finca, nebenkosten, hausgeld, wg, untermiete, zwischenmiete, vermieter, unterkunft, wohnen",
    "alquiler, piso, casa, apartamento, fianza, hogar, casa rural, casero, alojamiento, vivienda, hipoteca, comunidad",
  ],
  ["house-with-garden", "countryside, farm, farm stay, agriturismo", "schrebergarten, kleingarten, landhaus, bauernhof", "granja, cortijo"],
  [
    "hotel",
    "hotel, hotels, hostel, hostels, booking, booking.com, room, rooms, motel, resort, inn, guesthouse, b&b, bed and breakfast, minibar, expedia, trivago, agoda, hostelworld, city tax, tourist tax, check in, checkout, holiday inn, room service",
    "hotel*, *hotel, zimmer*, hotelzimmer, pension, gasthaus, gasthof, jugendherberge, herberge, hotelrechnung, kurtaxe, hrs",
    "hostal, pensión, parador, albergue, habitación, habitaciones, tasa turística",
  ],
  ["tent", "tent, tents, campsite, camping pitch", "zelt*, zelten, campingplatz, stellplatz", "tienda de campaña, carpa"],
  ["camping", "camping, camp, campground, campervan, camper, caravan, glamping, campfire, rv", "campen, wohnmobil, wohnwagen, lagerfeuer", "acampada, autocaravana"],
  ["bed", "nights, bed, mattress, bedding, sleep, pillow, pillows, duvet", "übernachtung*, übernachtungen, nächte, bett*, matratze, bettwäsche, schlafen, kissen", "noches, cama, colchón, sábanas, almohada"],
  [
    "couch-and-lamp",
    "ikea, furniture, sofa, couch, lamp, shelf, chair, chairs, desk, wardrobe, decor, home decor, rug, curtains, wayfair, jysk, interior",
    "möbel*, lampe*, stuhl, stühle, schreibtisch, schrank*, deko*, teppich, vorhänge, mömax, xxxlutz, höffner, einrichtung",
    "muebles, sofá, lámpara, estantería, silla, sillas, escritorio, armario, decoración, alfombra, cortinas, conforama",
  ],
  ["key", "key, keys, locksmith, lock, escape room, padlock, spare key", "schlüssel*, *schlüssel, schlüsseldienst, vorhängeschloss", "llave, llaves, cerrajero, cerradura, candado"],

  // ---- going out ----
  [
    "ticket",
    "ticket, tickets, entry, admission, entrance, museum, museums, tour, tours, exhibition, gallery, guided tour, sightseeing, zoo, aquarium, castle, palace, cathedral, city pass, citypass, day pass, attraction, attractions, monument, excursion, day trip, walking tour, free tour, getyourguide, viator, tiqets, tower, viewpoint",
    "eintritt*, eintrittskarte, eintrittskarten, karten, museum*, ausstellung, galerie, führung, stadtführung, tierpark, schloss, kurkarte, sehenswürdigkeit, sehenswürdigkeiten, ausflug, tagesausflug, tagestour, turm, aussichtsplattform",
    "entrada, entradas, museo, museos, exposición, galería, visita, visita guiada, acuario, castillo, palacio, catedral, sagrada familia, alhambra, boleto, boletos, billete, billetes, monumento, excursión, mirador",
  ],
  ["admission-tickets", "raffle, lottery, lotto, wristband", "tombola, lose, eurojackpot", "lotería, rifa, sorteo"],
  ["clapper-board", "cinema, movie, movies, film, films, movie night, imax, odeon, vue, cineplex, movie tickets", "kino*, film*, filmabend, cinemaxx, cinestar, uci, kinokarten, autokino", "cine, cines, película, películas, peli, pelis, yelmo, cinesa, kinepolis"],
  ["performing-arts", "theater, theatre, opera, show, musical, ballet, cabaret, comedy, stand up, standup, improv, circus, philharmonic, orchestra", "theater*, oper, ballett, kabarett, zirkus, varieté, schauspielhaus, staatsoper, philharmonie, orchester", "teatro, comedia, circo, espectáculo, función, zarzuela, flamenco, monólogo, obra de teatro"],
  ["ferris-wheel", "festival, festivals, amusement, theme park, amusement park, funfair, fun fair, disneyland, europapark, legoland, rollercoaster, ferris wheel, carnival, port aventura, portaventura, tivoli", "freizeitpark, kirmes, jahrmarkt, volksfest, rummel, phantasialand, heide park, achterbahn, riesenrad, karneval, fasching, prater, wasen, schützenfest", "feria, parque de atracciones, carnaval, feria de abril, atracciones"],
  ["guitar", "guitar, instrument, instruments, music lesson, music lessons, band, rehearsal, strings, piano, drums, violin, ukulele", "gitarre*, musikunterricht, bandprobe, proberaum, saiten, klavier, schlagzeug, geige, musikschule", "guitarra, instrumento, ensayo, batería, violín"],
  ["microphone", "concert, concerts, karaoke, gig, gigs, live music, open mic, singing, podcast, mic, ticketmaster, recital", "konzert*, konzerte, livemusik, konzertkarten, mikrofon, eventim", "concierto, conciertos, micrófono"],
  ["headphone", "spotify, music, headphones, airpods, earbuds, apple music, deezer, tidal, soundcloud, audible, audiobook, youtube music, playlist", "musik, kopfhörer, hörbuch", "música, auriculares, audiolibro, cascos"],
  ["video-game", "games, playstation, nintendo, xbox, steam, ps5, ps4, gaming, arcade, twitch, fifa, zelda, mario kart, minecraft, fortnite, epic games, controller, lan party, esports, video game, video games, videogame", "videospiel, videospiele, spielhalle, konsole, zocken", "videojuego, videojuegos, recreativos, consola"],
  ["game-die", "board game, board games, boardgame, boardgames, game night, dice, cards, card game, card games, poker, casino, bet, bets, betting, bingo, monopoly, catan, tabletop, dnd", "brettspiel, brettspiele, spieleabend, würfel, kartenspiel, wette, wetten, spiele, skat, doppelkopf", "juego de mesa, juegos de mesa, dados, apuesta, apuestas, cartas, baraja, quiniela"],
  ["bowling", "bowling", "kegeln, kegelbahn, bowlen", "bolos, bolera"],
  ["soccer-ball", "football, soccer, futsal, stadium, champions league, world cup, five a side, footy", "fußball*, kicker, kicken, bundesliga, stadion, bolzen", "fútbol, estadio, partido, la liga, mundial, eurocopa, cancha, pachanga"],
  ["basketball", "basketball, nba, hoops", "", "baloncesto, básquet"],
  ["tennis", "tennis, padel, paddle tennis, squash, badminton, racket, ping pong, pingpong, table tennis, pickleball", "tennis*, tischtennis, schläger", "tenis, pádel, pista de padel, raqueta"],
  ["skis", "ski, skiing, lift pass, skipass, ski pass, snowboard, ski rental, ski hire, apres ski, piste, sledding, snow, ski school", "ski*, skifahren, snowboard*, skiverleih, liftkarte, rodeln, schlitten, langlauf, skikurs, skilift", "esquí, esquiar, forfait, trineo"],
  [
    "running-shoe",
    "shoes, shoe, sneaker, sneakers, trainers, running, jogging, marathon, half marathon, gym, fitness, workout, training, crossfit, yoga, pilates, sports, sport, nike, adidas, foot locker, hiking, hike, climbing, bouldering, boots",
    "schuhe, schuh*, joggen, halbmarathon, fitness*, fitnessstudio, mcfit, sport*, sportverein, urban sports, sportsachen, stiefel, deichmann, wandern, wanderung, klettern, bouldern, boulderhalle, kletterhalle, turnschuhe",
    "zapatos, zapatillas, maratón, carrera, gimnasio, entrenamiento, deporte, deportes, botas, senderismo, escalada, rocódromo",
  ],

  // ---- wearing ----
  ["t-shirt", "shirt, shirts, tshirt, t-shirt, jersey, merch, merchandise, hoodie, sweater, jacket, coat, uniform, costume, costumes", "trikot, pullover, pulli, jacke*, mantel, kostüm, verkleidung, hemd", "camiseta, camisetas, sudadera, chaqueta, abrigo, disfraz, disfraces, camisa"],
  ["dress", "dress, skirt, wedding dress, outfit, gown, blouse, suit, tailor, alterations", "kleid*, brautkleid, bluse, dirndl, tracht, anzug, schneider, schneiderei, änderungsschneiderei", "vestido, falda, blusa, traje, sastre"],
  ["jeans", "jeans, pants, trousers, shorts, leggings, levis, chinos", "hose*, hosen", "pantalones, pantalón, vaqueros"],
  ["sunglasses", "sunglasses, glasses, optician, contact lenses, ray ban, rayban, specsavers", "sonnenbrille*, brille*, optiker, kontaktlinsen, fielmann, mister spex", "gafas de sol, gafas, óptica, lentes, lentillas"],

  // ---- occasions ----
  [
    "wrapped-gift",
    "gift, gifts, present, presents, gift card, voucher, secret santa, wedding gift, wrapping, donation, donations, charity",
    "geschenk*, *geschenk, geschenke, gutschein*, wichteln, mitbringsel, gastgeschenk, geschenkpapier, spende, spenden",
    "regalo, regalos, tarjeta regalo, amigo invisible, amigo secreto, obsequio, donación, donativo",
  ],
  ["balloon", "balloon, balloons, decorations, helium, kids party", "luftballon, luftballons, dekoration, kindergeburtstag", "globo, globos, decoraciones"],
  [
    "party-popper",
    "party, parties, new year, new years, celebration, celebrate, bachelor party, bachelorette, stag do, hen do, hen party, wedding, anniversary, housewarming, farewell, graduation, fireworks, confetti, club, clubbing, disco, nightclub, techno, rave, baby shower, afterwork, after work, surprise",
    "party*, *party, feier*, *feier, silvester*, feiern, jga, junggesellenabschied, hochzeit*, jubiläum, einweihung, einweihungsparty, abschied, abschiedsfeier, abiball, abifeier, feuerwerk, böller, konfetti, taufe, konfirmation, firmung, polterabend, sommerfest, betriebsfeier, überraschung",
    "fiesta, fiestas, nochevieja, año nuevo, celebración, celebrar, despedida, despedida de soltero, despedida de soltera, boda, aniversario, graduación, fuegos artificiales, petardos, discoteca, bautizo, comunión, verbena, cotillón, sorpresa",
  ],
  ["bouquet", "flowers, flower, bouquet, florist, roses, tulips, wreath, funeral", "blumen*, blumenstrauß, strauß, blumenladen, rosen, tulpen, fleurop, kranz, beerdigung, trauerfeier", "flores, ramo, florista, floristería, rosas"],
  ["christmas-tree", "christmas, xmas, christmas market, advent", "weihnacht*, weihnachten, weinachten, weihnachtsmarkt, advent*, adventskalender, nikolaus, christbaum, tannenbaum, weihnachtsbaum, weihnachtsfeier, lebkuchen, stollen", "navidad, árbol de navidad, nochebuena, reyes, reyes magos, navideño, navideña, cesta de navidad, turrón, mercadillo navideño"],

  // ---- at home ----
  ["light-bulb", "electric, electricity, power, energy, utilities, utility, electric bill, power bill, light bulb, light bulbs, bills, british gas, octopus energy, edf", "strom*, energie*, glühbirne, glühbirnen, stadtwerke, vattenfall, eon", "luz, electricidad, energía, bombilla, bombillas, endesa, iberdrola, naturgy, suministros"],
  ["high-voltage", "charging, ionity, ev charging, wallbox, batteries, power bank, powerbank", "ladesäule, batterien, akku", "pilas, punto de recarga"],
  ["droplet", "water, water bill, pool, swimming, water park, aquapark", "wasser*, *wasser, abwasser, mineralwasser, sprudel, schwimmbad, schwimmen, freibad, hallenbad, badesee, erlebnisbad", "agua, piscina, nadar"],
  ["fire", "heating, gas bill, firewood, fireplace, propane, charcoal, candles", "heizung*, heizkosten, gasrechnung, brennholz, kamin, kaminholz, pellets, heizöl, gasflasche, propan, grillkohle, kohle, briketts, kerzen, feuerholz, fernwärme", "calefacción, leña, butano, bombona, carbón, velas"],
  [
    "mobile-phone",
    "phone, mobile, sim, vodafone, o2, phone bill, prepaid, top up, top-up, iphone, android, samsung, t-mobile, verizon, esim, roaming, data plan, smartphone, phone case, charger, app, apps, app store, google play",
    "handy*, telekom, telefon*, handyvertrag, handyrechnung, aufladen, guthaben, simkarte, datenvolumen, handyhülle, ladekabel",
    "móvil, teléfono, movistar, yoigo, recarga, datos, tarifa, celular, cargador",
  ],
  [
    "laptop",
    "laptop, computer, pc, macbook, software, license, cloud, icloud, dropbox, google one, github, chatgpt, openai, claude, adobe, microsoft, notion, figma, monitor, keyboard, mouse, printer, toner, ink, usb, ssd, hard drive, tablet, ipad, tech, electronics, mediamarkt, media markt, saturn, apple store, apple, currys, best buy, fnac, coworking",
    "rechner, lizenz, tastatur, maus, drucker*, druckerpatronen, festplatte, technik, elektronik, conrad, cyberport",
    "ordenador, portátil, licencia, teclado, ratón, impresora, tinta, disco duro, electrónica, pccomponentes",
  ],
  ["television", "netflix, tv, disney, streaming, hbo, television, prime video, amazon prime, youtube, youtube premium, dazn, sky tv, sky sports, apple tv, paramount, crunchyroll, tv licence, tv license, hulu, roku, chromecast, fire tv, projector", "rundfunk*, rundfunkbeitrag, gez, fernseher, fernsehen, joyn, beamer, sky abo, sky ticket", "tele, televisión, filmin, proyector"],
  ["globe-with-meridians", "internet, wifi, wi-fi, broadband, dsl, fiber, fibre, router, vpn, website, web, domain, hosting, starlink", "internet*, wlan*, glasfaser, webseite, internetrechnung", "fibra, página web, dominio"],
  [
    "books",
    "book, books, bookstore, bookshop, library, kindle, ebook, ebooks, novel, textbook, textbooks, comic, comics, manga, magazine, magazines, newspaper, waterstones, reading, tuition, school, uni, university, lessons, workshop, seminar, language course, stationery, pens, school supplies",
    "buch*, bücher, buchhandlung, bibliothek, bücherei, lehrbuch, schulbücher, zeitschrift, zeitschriften, zeitung, thalia, hugendubel, lektüre, studiengebühren, semesterbeitrag, schule*, kurs*, kurse, unterricht, nachhilfe, sprachkurs, schreibwaren, stifte, hefte, schulsachen",
    "libro, libros, librería, biblioteca, novela, revista, revistas, periódico, casa del libro, matrícula, colegio, escuela, universidad, curso, cursos, clases, papelería, bolígrafos, cuadernos, material escolar",
  ],

  // ---- health and care ----
  ["pill", "pharmacy, medicine, medication, pills, ibuprofen, paracetamol, aspirin, prescription, vitamins, supplements, antibiotics, cvs, walgreens, band-aid, plasters, covid test, masks, first aid", "apotheke*, medikament, medikamente, tabletten, pille, rezeptgebühr, vitamine, antibiotika, medizin, pflaster, coronatest, schnelltest, masken, ffp2, erste hilfe", "farmacia, medicina, medicinas, medicamento, medicamentos, pastillas, aspirina, vitaminas, antibióticos, tiritas, mascarillas, botiquín"],
  ["stethoscope", "doctor, doctors, doc, gp, physician, checkup, check-up, physio, physiotherapy, therapy, therapist, psychologist, health, health insurance, vaccination, osteopath, chiropractor, dermatologist", "arzt*, *arzt, ärztin, hausarzt, kinderarzt, praxis, arztpraxis, physiotherapie, therapie, psychologe, gesundheit, krankenkasse, krankenversicherung, impfung, osteopathie, heilpraktiker, frauenarzt, orthopäde", "médico, médica, consulta, fisio, fisioterapia, fisioterapeuta, terapia, psicólogo, psicóloga, seguro médico, vacuna, ginecólogo, pediatra"],
  ["tooth", "dentist, dental, teeth, tooth, toothpaste, toothbrush, orthodontist, braces, hygienist", "zahnarzt*, zahn*, zähne, zahnpasta, zahnbürste, zahnreinigung, kieferorthopäde, zahnspange, zahnersatz", "dentista, pasta de dientes, cepillo de dientes, ortodoncia, brackets, muelas, empaste"],
  ["hospital", "hospital, clinic, emergency, ambulance, surgery, operation, rehab", "krankenhaus, klinik*, notaufnahme, notfall, krankenwagen, uniklinik, reha", "clínica, urgencias, ambulancia, cirugía, operación, sanatorio"],
  ["dog-face", "dog, dogs, vet, vets, dog food, puppy, dog walker, leash, pet, pets, pet food, pet shop, zooplus, kennel, dog sitter, pet sitter", "hund*, hunde, tierarzt, hundefutter, welpe, hundesitter, hundeschule, gassi, leine, haustier, haustiere, tierfutter, futter*, fressnapf, zoohandlung, hundesteuer, tierheim", "perro, perros, veterinario, veterinaria, cachorro, correa, mascota, mascotas, kiwoko, tiendanimal, guardería canina, peluquería canina, pienso"],
  ["cat-face", "cat, cats, kitten, cat food, litter, whiskas", "katze*, katzen, kätzchen, katzenfutter, katzenstreu, kratzbaum", "gato, gatos, gatito, arena para gatos"],
  ["baby-bottle", "baby, diapers, nappies, baby food, pampers, stroller, pram, buggy, crib, babysitter, daycare, nursery, nanny, pacifier", "baby*, windeln, babynahrung, kinderwagen, kinderbett, kita*, kindergarten, wickeln, schnuller, tagesmutter, krippe", "bebé, pañales, cochecito, cuna, guardería, niñera, canguro, chupete"],
  ["teddy-bear", "toy, toys, lego, playmobil, teddy, plush, kids, children, toys r us, smyths, puzzle, doll, barbie, playground, trampoline, pokemon", "spielzeug*, kuscheltier, stofftier, kinder*, spielwaren, puppe, spielplatz, trampolin", "juguete, juguetes, peluche, niños, juguetería, rompecabezas, muñeca, parque infantil"],
  ["scissors", "scissors, craft, crafts, sewing, fabric, wool, knitting, yarn, hobby, hobbies", "schere, basteln, bastelsachen, bastelbedarf, nähen, nähzeug, stoff*, wolle, stricken, garn", "tijeras, manualidades, costura, tela, telas, lana"],
  ["lipstick", "makeup, make-up, cosmetics, lipstick, sephora, douglas, beauty, nails, manicure, pedicure, waxing, perfume, mascara, skincare, skin care, lashes", "schminke, kosmetik*, lippenstift, nagelstudio, maniküre, pediküre, parfum, parfüm, kosmetikerin, flaconi, wimpern", "maquillaje, cosméticos, pintalabios, uñas, manicura, pedicura, primor, druni, pestañas, esteticista, perfumería"],
  ["soap", "drugstore, superdrug, toiletries, soap, shampoo, shower gel, deodorant, hygiene, spa, wellness, sauna, massage, hammam, thermal bath, baths, tampons, razor", "drogerie*, dm, rossmann, müller, bipa, budni, seife, duschgel, deo, hygieneartikel, therme, periodenprodukte, rasierer", "droguería, jabón, champú, gel de ducha, desodorante, higiene, masaje, masajes, balneario, compresas, maquinilla, cuchillas"],
  ["roll-of-paper", "toilet paper, toiletpaper, kitchen roll, paper towels, tissues, napkins, loo roll", "klopapier, toilettenpapier, küchenrolle, küchenpapier, taschentücher, servietten, klorollen, zewa", "papel higiénico, papel de cocina, pañuelos, servilletas"],
  ["broom", "cleaning, cleaner, cleaners, cleaning fee, cleaning supplies, household, dish soap, bin bags, trash bags, garbage, rubbish, sponge, vacuum, hoover, mop, bleach", "~putz*, putzen, putzmittel, putzfrau, putzhilfe, reinigung*, reinigungskraft, endreinigung, haushalt*, spülmittel, müllbeutel, müll*, schwamm, staubsauger", "limpieza, limpiar, productos de limpieza, lavavajillas, bolsas de basura, basura, esponja, aspiradora, fregona, lejía, limpiadora"],
  ["hammer", "hammer, handyman, craftsman, renovation, construction, painter, paint, plumber, electrician, carpenter", "handwerker*, renovierung, renovieren, bauarbeiten, umbau, sanierung, maler, farbe*, streichen, klempner, installateur, elektriker, schreiner, tischler, zimmermann", "manitas, reforma, reformas, obra, obras, pintor, pintura, fontanero, electricista, carpintero"],
  ["toolbox", "repair, repairs, tools, tool, hardware, hardware store, b&q, home depot, screwfix, lowes, diy, mechanic, fix, fixing, maintenance, screws, drill, spare part, spare parts", "reparatur*, werkzeug*, baumarkt, obi, hornbach, bauhaus, toom, hagebau, heimwerken, mechaniker, werkstatt, wartung, schrauben, bohrmaschine, ersatzteil, ersatzteile, dübel", "reparación, reparaciones, herramientas, leroy merlin, bricomart, bricolaje, ferretería, mecánico, taller mecánico, arreglo, arreglar, mantenimiento, tornillos, taladro, repuesto, repuestos, recambios"],
  ["potted-plant", "plant, plants, garden, gardening, garden centre, garden center, soil, seeds, gardener, lawn, mower, herbs, monstera, cactus, fertilizer", "pflanze*, pflanzen, garten*, gartenarbeit, gartencenter, erde, blumenerde, samen, übertopf, dehner, gärtnerei, gärtner, rasen*, rasenmäher, hecke, kräuter, balkonpflanzen, zimmerpflanze, zimmerpflanzen, kaktus, baumschule, dünger", "planta, plantas, jardín, jardinería, vivero, tierra, semillas, maceta, macetas, jardinero, césped, hierbas"],

  // ---- away ----
  ["beach-with-umbrella", "beach, holiday, holidays, vacation, sunbed, sunbeds, parasol, sunscreen, beach club, seaside, getaway, weekend away, snorkel, snorkeling, diving, surf, surfing, surfboard, kitesurf, windsurf, all inclusive", "strand*, urlaub*, *urlaub, liege, liegen, strandkorb, sonnenschirm, sonnencreme, ferien*, kurzurlaub, schnorcheln, tauchen, surfen, surfkurs, pauschalreise", "playa, vacaciones, hamaca, hamacas, tumbona, tumbonas, sombrilla, crema solar, protector solar, escapada, semana santa, buceo"],
  ["camera", "photo, photos, camera, photographer, photo booth, photobooth, prints, photo book, passport photos, gopro, lens, drone, video, videos, film developing, polaroid, instax, tripod, photoshoot", "foto*, fotos, kamera*, fotograf, fotobox, abzüge, fotobuch, passfotos, objektiv, drohne, filmentwicklung, cewe, stativ", "cámara, fotógrafo, fotomatón, álbum de fotos, fotos carnet, dron, vídeo, revelado, trípode, sesión de fotos"],
  ["cigarette", "cigarette, cigarettes, tobacco, smokes, vape, vapes, hookah, snus, cigars, lighter, marlboro, iqos, elfbar", "zigaretten, zigarette, tabak*, kippen, e-zigarette, shisha*, zigarren, tabakladen, feuerzeug", "tabaco, cigarrillos, cigarros, vaper, cachimba, puros, estanco, mechero"],
  ["barber-pole", "haircut, barber, hairdresser, hair, hair salon, barbershop, barber shop, coiffeur", "friseur*, frisör, haarschnitt, haare, strähnchen", "peluquería, peluquero, peluquera, corte de pelo, barbero, barbería, pelo, mechas"],
];

/**
 * Words that look like one of the above, half-typed or misspelt, and aren't: left alone, so they keep
 * the neutral picture. Small on purpose; the tests hold the cases that put each one here.
 */
export const NOT_THESE =
  "business, eisen, rente, renten, feierabend, schwein, schweine, automat, automaten, automatic, automatisch, trail, launch, bench, past, part, parts, story, stories, waiter, paste, the, and, for, with, from, mit, bei, von, und, der, die, das, den, dem, ein, eine, con, para, por, del, los, las, una, uno, que, mark, marc, marco, ben, tom, tim, max, sam, kim, jan, pia, mia, lea, eva, ana, anna, paul, lars, karl, hans, hanna, hannah, rosa, clara, marta, martha, martin, martina, marie, maria, marina, karen, karin, peter, petra, phil, philip, philipp, carl, carlos, carla, carmen, pablo, pedro, paula, laura, lara, lena, leon, luis, luisa, lukas, lucas, felix, franz, frank, fran, steve, steven, stefan, stella, sara, sarah, sandra, simon, sofia, sophie, hugo, bruno, mario, diego, elena, emma, emil, emily, chris, tina, nina, nico, nora, lisa, linda, alex, alba, toni, tony, jorge, javier, julia, julian, jonas, jakob, jacob, james, john, josef, jose, juan, david, daniel, dani, moritz, marcel, florian, flo, fabian, tobias, tobi, basti, bastian, kathi, katrin, kate, katja, katia, andi, andre, andrea, andreas, hello, thanks, danke, gracias, test, misc, other, stuff, things, various, sonstiges, diverses, varios, otros, share, split, half, rest, total, polo, bob, night, table, ride, trip, mas, sal";

/** The same, for words that only collide once their umlaut is folded away: "Bär" is not a bar. */
export const NOT_THESE_AS_WRITTEN = "bürger, bürgeramt, bürgerbüro, bär, bären, für, tür";
