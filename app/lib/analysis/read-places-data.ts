// Place names used to read an address. Only what the address rules need, not a full atlas.

export const usStates: Record<string, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont",
  VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico",
};

export const caProvinces: Record<string, string[]> = {
  ON: ["Ontario"], QC: ["Quebec", "Québec"], BC: ["British Columbia"], AB: ["Alberta"], MB: ["Manitoba"],
  SK: ["Saskatchewan"], NS: ["Nova Scotia"], NB: ["New Brunswick"], NL: ["Newfoundland and Labrador", "Newfoundland"],
  PE: ["Prince Edward Island"], YT: ["Yukon"], NT: ["Northwest Territories"], NU: ["Nunavut"],
};

/** Country names as people write them in an address. Bare "US" is left out: it is also the word "us". */
export const countryNames: Record<string, string[]> = {
  US: ["United States of America", "United States", "USA", "U.S.A.", "U.S."],
  CA: ["Canada"],
  GB: ["United Kingdom", "Great Britain", "Northern Ireland", "England", "Scotland", "Wales", "UK", "U.K."],
  IE: ["Republic of Ireland", "Ireland", "Éire"],
  DE: ["Federal Republic of Germany", "Germany", "Deutschland", "Allemagne", "Germania", "Alemania", "Tyskland", "Duitsland"],
  AT: ["Austria", "Österreich", "Oesterreich", "Osterreich", "Autriche", "Østrig", "Österrike", "Oostenrijk"],
  CH: ["Switzerland", "Schweiz", "Suisse", "Svizzera"],
  LI: ["Liechtenstein"],
  FR: ["France"],
  NL: ["The Netherlands", "Netherlands", "Nederland", "Holland"],
  BE: ["Belgium", "België", "Belgique", "Belgien"],
  LU: ["Luxembourg", "Luxemburg"],
  DK: ["Denmark", "Danmark"],
  SE: ["Sweden", "Sverige"],
  NO: ["Norway", "Norge"],
  FI: ["Finland", "Suomi"],
  IS: ["Iceland", "Ísland"],
  ES: ["Spain", "España"],
  PT: ["Portugal"],
  IT: ["Italy", "Italia"],
  PL: ["Poland", "Polska"],
  CZ: ["Czech Republic", "Czechia", "Česko"],
  SK: ["Slovakia"],
  SI: ["Slovenia"],
  HR: ["Croatia"],
  HU: ["Hungary"],
  RO: ["Romania"],
  GR: ["Greece"],
  EE: ["Estonia"],
  LV: ["Latvia"],
  LT: ["Lithuania"],
  TR: ["Turkey", "Türkiye"],
  AU: ["Australia"],
  NZ: ["New Zealand"],
  JP: ["Japan"],
  CN: ["China"],
  HK: ["Hong Kong"],
  SG: ["Singapore"],
  IN: ["India"],
  PK: ["Pakistan"],
  AE: ["United Arab Emirates", "UAE"],
  MX: ["Mexico", "México"],
  BR: ["Brazil", "Brasil"],
  ZA: ["South Africa"],
};

const list = (text: string) => new Set(text.split(",").map((name) => name.trim().toLowerCase()));

export const germanCities = list(`Berlin, Hamburg, München, Munich, Köln, Cologne, Frankfurt, Frankfurt am Main, Stuttgart, Düsseldorf,
  Dortmund, Essen, Leipzig, Bremen, Dresden, Hannover, Hanover, Nürnberg, Nuremberg, Duisburg, Bochum, Wuppertal, Bielefeld, Bonn,
  Münster, Karlsruhe, Mannheim, Augsburg, Wiesbaden, Gelsenkirchen, Mönchengladbach, Braunschweig, Chemnitz, Kiel, Aachen, Halle,
  Magdeburg, Freiburg, Freiburg im Breisgau, Krefeld, Lübeck, Oberhausen, Erfurt, Mainz, Rostock, Kassel, Hagen, Hamm, Saarbrücken,
  Mülheim, Potsdam, Ludwigshafen, Oldenburg, Leverkusen, Osnabrück, Solingen, Heidelberg, Herne, Neuss, Darmstadt, Paderborn,
  Regensburg, Ingolstadt, Würzburg, Wolfsburg, Fürth, Ulm, Heilbronn, Offenbach, Göttingen, Pforzheim, Bottrop, Trier,
  Recklinghausen, Reutlingen, Bremerhaven, Koblenz, Bergisch Gladbach, Jena, Remscheid, Erlangen, Moers, Siegen, Hildesheim,
  Salzgitter, Cottbus, Kaiserslautern, Gütersloh, Schwerin, Witten, Gera, Iserlohn, Ludwigsburg, Hanau, Esslingen, Zwickau, Düren,
  Ratingen, Flensburg, Lüneburg, Konstanz, Marburg, Gießen, Tübingen, Bamberg, Bayreuth, Passau, Rosenheim, Landshut, Weimar,
  Baden-Baden, Wismar, Stralsund, Greifswald, Herzogenaurach`);

export const austrianCities = list(`Wien, Vienna, Graz, Linz, Salzburg, Innsbruck, Klagenfurt, Klagenfurt am Wörthersee, Villach, Wels,
  St. Pölten, Sankt Pölten, Dornbirn, Wiener Neustadt, Steyr, Feldkirch, Bregenz, Leonding, Klosterneuburg, Wolfsberg, Leoben,
  Krems, Krems an der Donau, Traun, Amstetten, Lustenau, Kapfenberg, Mödling, Hallein, Kufstein, Traiskirchen, Schwechat, Braunau,
  Saalfelden, Ansfelden, Tulln, Hohenems, Bludenz, Ternitz, Perchtoldsdorf, Bad Ischl, Gmunden, Wörgl, Schwaz, Kitzbühel,
  Zell am See, Eisenstadt, Bruck an der Mur, Hall in Tirol, Vöcklabruck, Ried im Innkreis`);

export const swissCities = list(`Zürich, Zurich, Genf, Genève, Geneva, Basel, Bern, Lausanne, Luzern, Lucerne, St. Gallen, Winterthur,
  Lugano, Biel, Bienne, Thun, Zug, Schaffhausen, Chur, Fribourg, Neuchâtel, Sion, Aarau, Olten, Solothurn, Frauenfeld`);
