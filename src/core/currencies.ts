/**
 * Which currency is used where, and so which one a new group most likely wants. Pure: what the device
 * says (its languages, its time zone) comes in as arguments, so the CLI and the tests ask the same question.
 */
import { isCurrency } from "./money.ts";

/**
 * Every country and territory (ISO 3166) with the currency it uses (ISO 4217), as of 2026: Bulgaria is on
 * the euro, Curaçao and Sint Maarten on the Caribbean guilder. Where a newer code may be unknown to an
 * older browser, the one before it follows after a slash ("XCG/ANG"): the first this runtime knows counts.
 */
const BY_REGION =
  "AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:EUR BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL BS:BSD BT:BTN BW:BWP BY:BYN BZ:BZD " +
  "CA:CAD CC:AUD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CW:XCG/ANG CX:AUD CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD EC:USD EE:EUR EG:EGP EH:MAD ER:ERN ES:EUR ET:ETB " +
  "FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GT:GTQ GU:USD GW:XOF GY:GYD HK:HKD HN:HNL HR:EUR HT:HTG HU:HUF " +
  "ID:IDR IE:EUR IL:ILS IM:GBP IN:INR IO:USD IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KP:KPW KR:KRW KW:KWD KY:KYD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR LY:LYD " +
  "MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MP:USD MQ:EUR MR:MRU MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NC:XPF NE:XOF NF:AUD NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR NR:AUD NU:NZD NZ:NZD " +
  "OM:OMR PA:PAB PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PN:NZD PR:USD PS:ILS PT:EUR PW:USD PY:PYG QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG SE:SEK SG:SGD SH:SHP SI:EUR SJ:NOK SK:EUR SL:SLE/SLL SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SX:XCG/ANG SY:SYP SZ:SZL " +
  "TC:USD TD:XAF TG:XOF TH:THB TJ:TJS TK:NZD TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD VI:USD VN:VND VU:VUV WF:XPF WS:WST XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:ZWG/USD";

/**
 * The country a time zone is in, for the places people are most likely to be. Only asked when the
 * language doesn't really say (see `localCurrency`); a zone not listed here says nothing.
 */
const BY_ZONE =
  "Europe/Amsterdam:NL Europe/Andorra:AD Europe/Athens:GR Europe/Belgrade:RS Europe/Berlin:DE Europe/Bratislava:SK Europe/Brussels:BE Europe/Bucharest:RO Europe/Budapest:HU Europe/Busingen:DE Europe/Chisinau:MD Europe/Copenhagen:DK Europe/Dublin:IE Europe/Gibraltar:GI Europe/Guernsey:GG Europe/Helsinki:FI " +
  "Europe/Isle_of_Man:IM Europe/Istanbul:TR Europe/Jersey:JE Europe/Kaliningrad:RU Europe/Kiev:UA Europe/Kyiv:UA Europe/Lisbon:PT Europe/Ljubljana:SI Europe/London:GB Europe/Luxembourg:LU Europe/Madrid:ES Europe/Malta:MT Europe/Mariehamn:AX Europe/Minsk:BY Europe/Monaco:MC Europe/Moscow:RU Europe/Oslo:NO " +
  "Europe/Paris:FR Europe/Podgorica:ME Europe/Prague:CZ Europe/Riga:LV Europe/Rome:IT Europe/San_Marino:SM Europe/Sarajevo:BA Europe/Skopje:MK Europe/Sofia:BG Europe/Stockholm:SE Europe/Tallinn:EE Europe/Tirane:AL Europe/Vaduz:LI Europe/Vatican:VA Europe/Vienna:AT Europe/Vilnius:LT Europe/Warsaw:PL " +
  "Europe/Zagreb:HR Europe/Zurich:CH Atlantic/Canary:ES Atlantic/Madeira:PT Atlantic/Azores:PT Atlantic/Reykjavik:IS Africa/Ceuta:ES " +
  "Asia/Tokyo:JP Asia/Seoul:KR Asia/Shanghai:CN Asia/Hong_Kong:HK Asia/Taipei:TW Asia/Singapore:SG Asia/Bangkok:TH Asia/Ho_Chi_Minh:VN Asia/Saigon:VN Asia/Jakarta:ID Asia/Kolkata:IN Asia/Calcutta:IN Asia/Dubai:AE Asia/Jerusalem:IL Asia/Tel_Aviv:IL " +
  "Asia/Manila:PH Asia/Kuala_Lumpur:MY Asia/Karachi:PK Asia/Dhaka:BD Asia/Riyadh:SA Asia/Qatar:QA Asia/Kathmandu:NP Asia/Colombo:LK " +
  "America/Mexico_City:MX America/Cancun:MX America/Tijuana:MX America/Sao_Paulo:BR America/Argentina/Buenos_Aires:AR America/Buenos_Aires:AR America/Bogota:CO America/Lima:PE America/Santiago:CL America/Toronto:CA America/Vancouver:CA " +
  "America/Montreal:CA America/Edmonton:CA America/Winnipeg:CA America/Halifax:CA America/Caracas:VE America/Montevideo:UY America/Panama:PA America/Costa_Rica:CR America/Guatemala:GT America/Havana:CU America/Santo_Domingo:DO " +
  "America/Puerto_Rico:PR America/New_York:US America/Chicago:US America/Denver:US America/Los_Angeles:US America/Phoenix:US America/Anchorage:US America/Detroit:US Pacific/Honolulu:US " +
  "Australia/Sydney:AU Australia/Melbourne:AU Australia/Brisbane:AU Australia/Perth:AU Australia/Adelaide:AU Australia/Hobart:AU Australia/Darwin:AU Pacific/Auckland:NZ " +
  "Africa/Johannesburg:ZA Africa/Cairo:EG Africa/Casablanca:MA Africa/Lagos:NG Africa/Nairobi:KE Africa/Tunis:TN Africa/Algiers:DZ Africa/Accra:GH";

const pairs = (table: string) => table.split(" ").map((pair) => pair.split(":") as [string, string]);
const ZONES = new Map(pairs(BY_ZONE));
/** Region → its currency, the first of its codes this runtime knows. */
const REGIONS = new Map(pairs(BY_REGION).flatMap(([region, codes]) => {
  const known = codes.split("/").find((c) => isCurrency(c));
  return known ? [[region, known] as const] : [];
}));

/** The currency a country or territory uses ("CH" → "CHF"), if we know it. */
export const currencyOfRegion = (region: string | undefined): string | undefined => (region ? REGIONS.get(region.toUpperCase()) : undefined);

/** The countries and territories that use a currency ("CHF" → ["CH", "LI"]). */
export function regionsOf(currency: string): string[] {
  return [...REGIONS].filter(([, c]) => c === currency).map(([r]) => r);
}

/** Every currency someone uses somewhere today: what the picker offers. (Not the historical ones `Intl` also knows.) */
export const CURRENCIES: readonly string[] = [...new Set(REGIONS.values())].sort();

/** The country a time zone is in, for the places listed in `BY_ZONE`. */
export const regionOfZone = (zone: string | undefined) => (zone ? ZONES.get(zone) : undefined);

const tryLocale = (tag: string) => {
  try {
    return new Intl.Locale(tag);
  } catch {
    return undefined;
  }
};

/**
 * The currency people around here most likely use. The region of the first language that names one
 * ("de-CH" → CHF, "en-GB" → GBP). When that region is only the usual one for its language ("en-US",
 * "de-DE", "es-ES": English on an iPhone is US English the world over), the time zone has the last
 * word if it knows the country ("en-US" in Europe/Berlin → EUR, in America/Chicago → USD). With no
 * region at all ("de"), the time zone, then the language's usual country. EUR if nothing says.
 */
export function localCurrency(languages: readonly string[], timeZone?: string): string {
  const zone = regionOfZone(timeZone);
  for (const tag of languages) {
    const locale = tryLocale(tag);
    if (!locale?.region) continue;
    const usual = tryLocale(locale.language)?.maximize().region;
    const region = locale.region === usual && zone ? zone : locale.region;
    const currency = currencyOfRegion(region);
    if (currency) return currency;
  }
  return currencyOfRegion(zone) ?? currencyOfRegion(tryLocale(languages[0] ?? "")?.maximize().region) ?? "EUR";
}

/** A new group's currency: the one used last on this device, else the one around here (`localCurrency`). */
export function defaultCurrency(last: string | null | undefined, languages: readonly string[], timeZone?: string): string {
  return isCurrency(last) ? last : localCurrency(languages, timeZone);
}

/** What this device says about where it is: its languages and its time zone. */
export function deviceCurrency(last: string | null | undefined): string {
  const languages = typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  let zone: string | undefined;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    zone = undefined;
  }
  return defaultCurrency(last, languages, zone);
}
