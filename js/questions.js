/*
 * ===========================================================
 *  FRÅGORNA – redigera den här filen för att ändra quizet.
 * ===========================================================
 *
 * Frågetyper:
 *   quiz       – flerval, 2–4 alternativ. answer = index (0 = första).
 *                Bildfråga: skriv images: ['assets/a.jpg', …] (2–4 bilder) istället för options.
 *                Lagen sätter en nål på en bild i mobilen.
 *   truefalse  – Sant/Falskt. answer = true eller false.
 *   slider     – gissa ett tal. Ju närmare desto fler poäng.
 *                halfPointsAt = hur långt fel man kan vara och ändå få halva poängen.
 *                Poängen halveras igen för varje sådant steg (avtagande ju längre ifrån).
 *                unit: 'time' visar värdet som HH:MM (värdet räknas i minuter).
 *   order      – sätt i rätt ordning. Skriv items i RÄTT ordning, de blandas automatiskt.
 *   map        – sätt en nål på en karta. answer = [lat, lng].
 *                halfPointsAt = poäng efter avstånd: så många km fel ger halva poängen.
 *                Utan halfPointsAt: rätt/fel inom radiusKm.
 *                markers visas på kartan (tryck på en markör för att välja den).
 *                hideLabels: true = satellitkarta utan ortnamn. view = { center, zoom } styr startvyn.
 *   compass    – peka mobilen mot target = [lat, lng]. Full poäng inom fullWithin grader,
 *                sedan halveras poängen för varje halfPointsAt grader. Riktningen räknas från place nedan.
 *   stopwatch  – stoppa en dold klocka på target sekunder. Klockan syns de första visibleFor sekunderna.
 *   shake      – skaka mobilen i duration sekunder. fillSeconds = så länge tar det att fylla flaskan
 *                om man skakar för fullt (högre = svårare).
 *
 * wager: true = lagen får satsa upp till hälften av sina poäng innan frågan visas.
 *               category visas som ledtråd medan de satsar.
 *
 * Bild: lägg en bild i mappen assets/ och skriv t.ex.  image: 'assets/bild.jpg'
 *       Utan bild visas den stora emojin istället.
 * time: sekunder att svara (standard = defaultTime).
 * explanation: text som visas när rätt svar avslöjas (valfritt). \n ger ny rad.
 * practice: true = testfråga. Poängen visas men räknas inte, och den räknas inte som en fråga.
 */
window.QUIZ = {
  title: "Nyårsquiz 2026",
  subtitle: "Gott nytt år! 🥂",
  defaultTime: 30,
  wagerTime: 30, // sekunder att satsa poäng
  intro: ["IT'S KRISS QUIZ TIME", "YEAR OF 2026", "in the rear view window"],
  place: [59.33, 18.07], // Var festen är (Stockholm). Används för att räkna ut rätt kompassriktning.
  declination: 8, // Så många grader öster om äkta norr pekar en kompass (Stockholm ca 8).

  questions: [
    {
      type: "quiz",
      text: "Vilken svensk löpare gjorde historia med att vinna New York Marathon?",
      emoji: "🗽",
      options: ["Andreas Almgren", "Suldan Hassan", "Carolina Wikström", "Armand Duplantis"],
      answer: 0, // Andreas Almgren
      explanation: "Han är den första svensken som vunnit loppet, och det var hans första maraton någonsin.",
    },
    {
      type: "quiz",
      text: "Hur många dagar var Katie Zacharia Trumps pressekreterare?",
      emoji: "🎙️",
      options: ["1 dag", "5 dagar", "62 dagar", "27 dagar"],
      answer: 1, // 5 dagar
      explanation: "Hon hade beskrivits som advokat, men det kom fram att hon inte klarat advokatexamen.\nHon hann med en enda presskonferens.",
    },
    {
      type: "slider",
      text: "Hur många medaljer tog Sverige totalt under vinter-OS 2026?",
      emoji: "🏅",
      min: 0, max: 40, step: 1, bigStep: 5,
      unit: "medaljer",
      answer: 18,
      halfPointsAt: 7, // 7 fel ger halva poängen
      explanation: "8 guld, 6 silver och 4 brons, Sveriges bästa vinter-OS hittills.\nLika många medaljer som 2022, men fler silver.",
    },
    {
      type: "map",
      text: "Var tändes den olympiska elden inför vinter-OS 2026?",
      emoji: "🔥",
      answer: [37.638, 21.63],
      answerLabel: "Olympia, Grekland",
      fullWithin: 25,
      halfPointsAt: 500, // 500 km fel = halva poängen, 1000 km = en fjärdedel …
      hideLabels: true,
      view: { center: [48, 12], zoom: 3 },
      explanation: "Elden tänds alltid i antikens Olympia, inte i värdlandet.\nSedan bars den via Aten till Italien.",
      time: 40,
    },
    {
      type: "quiz",
      text: "Vad tog slut i OS-byn under vinter-OS i Italien?",
      emoji: "😱",
      options: ["Pastan", "Kondomerna", "Skidvallan", "Espresson"],
      answer: 1, // Kondomerna
      explanation: "Det gick åt 10 000 stycken på ungefär 2 800 idrottare.\nIOK:s talesperson: ”Det visar att alla hjärtans dag är i full gång i byn.”",
    },
    {
      type: "slider",
      text: "GTA VI har varit ett av de mest efterlängtade spelen under det senaste decenniet. Hur många exemplar hade sålts innan spelet ens hade släppts?",
      emoji: "🎮",
      min: 9, max: 51, step: 1, bigStep: 5,
      unit: "miljoner",
      answer: 32,
      halfPointsAt: 8, // 8 miljoner fel ger halva poängen
      explanation: "Spelet släpptes den 19 november och sålde för 3,79 miljarder dollar första dygnet.",
    },
    {
      type: "compass",
      text: "Ställ er upp! Peka mobilen mot Eiffeltornet",
      emoji: "🗼",
      target: [48.8584, 2.2945],
      targetName: "Eiffeltornet",
      answerLabel: "Eiffeltornet, Paris",
      fullWithin: 15,
      halfPointsAt: 30, // 30° utanför de första 15 = halva poängen
      time: 45,
    },
    {
      type: "quiz",
      text: "Vad förbjöds i Sverige den 1 juli?",
      emoji: "⚖️",
      options: ["Kusingifte", "Casinoreklam", "Att åka elsparkcykel på gångbana", "Sälja godis i skolcafeterior"],
      answer: 0, // Kusingifte
      explanation: "Lagen ska motverka hedersförtryck och press att gifta sig.",
    },
    {
      type: "quiz",
      text: "Vilken ledare i Europa förlorade valet i april 2026?",
      emoji: "🗳️",
      options: ["Robert Fico, Slovakien", "Giorgia Meloni, Italien", "Recep Tayyip Erdoğan, Turkiet", "Viktor Orbán, Ungern"],
      answer: 3, // Viktor Orbán. (Ta inte med Vučić, Serbien: han förlorade också ett val 2026.)
      explanation: "Orbán föll efter 16 år vid makten, mot Péter Magyar och partiet Tisza.\nI oktober förlorade även Serbiens ledare Aleksandar Vučić.",
    },
    {
      type: "quiz",
      text: "Vilket land röstade i augusti 2026 nej till att återuppta förhandlingarna om att gå med i EU?",
      emoji: "🇪🇺",
      options: ["Norge", "Schweiz", "Island", "Georgien"],
      answer: 2, // Island
      explanation: "Det var jämnt: ungefär 53 procent nej mot 47 procent ja.\nIsland ansökte redan 2009, men förhandlingarna har legat på is sedan 2013. 🧊",
    },
    {
      type: "quiz",
      text: "Vad godkändes i Europa 2026 för personer som förlorat synen av åldersförändringar i gula fläcken?",
      emoji: "👁️",
      options: ["Genterapi som väcker döda synceller", "Stamceller som växer till en ny gula fläck", "Ett chip som opereras in i ögat", "Kontaktlinser med Netflix"],
      answer: 2, // Ett chip (PRIMA)
      explanation: "Chippet heter PRIMA och används ihop med specialglasögon.\nEfter ett år klarade användarna i snitt ungefär fem rader till på syntavlan.",
    },
    {
      type: "quiz",
      text: "Vilken artist hade flest spelningar på Spotify 2026?",
      emoji: "🎧",
      options: ["Drake", "Taylor Swift", "Bad Bunny", "The Weeknd"],
      answer: 2, // Bad Bunny
      explanation: "Hans låtar strömmades över 19,5 miljarder gånger.\nHan har toppat listan fem gånger, fler än någon annan.",
    },
    {
      type: "slider",
      text: "Ungefär hur många gånger skickade SpaceX upp en raket under 2026?",
      emoji: "🚀",
      min: 5, max: 365, step: 5, bigStep: 25,
      unit: "gånger",
      answer: 140, // 141 till och med 26 december
      fullWithin: 5,
      halfPointsAt: 65, // 5 + 65: 70 fel ger halva poängen
      explanation: "Det är oftare än var tredje dag!\nRekordet från 2025, 165 uppskjutningar, stod sig ändå.",
    },
    {
      type: "stopwatch",
      text: "Stoppa klockan på exakt 20,26 sekunder!",
      emoji: "⏱️",
      target: 20.26,
      visibleFor: 5,
      halfPointsAt: 1, // 1 sekund fel = halva poängen
    },
    {
      type: "quiz",
      text: "Spelhajpen Activate öppnade i Mall of Scandinavia i november 2026, och Kriss & Mikaels hår är deras ansikte utåt. Vilket land kommer Activate ursprungligen från?",
      emoji: "🕹️",
      image: "assets/Activate.png",
      options: ["Japan", "Kanada", "Sydkorea", "USA"],
      answer: 1, // Kanada
      explanation: "Ett par startade det första i Winnipeg 2019, och nu finns fler än 80 i 12 länder.\nI Mall of Scandinavia finns nio spelrum.",
      time: 40,
    },
    {
      type: "quiz",
      text: "Vilken film hade störst intäkter 2026?",
      emoji: "🎬",
      options: ["Avengers: Doomsday", "The Odyssey", "Spider-Man: Brand New Day", "Toy Story 5"],
      answer: 2, // Spider-Man: Brand New Day
      explanation: "Den drog in cirka 2,54 miljarder dollar, före The Odyssey på 1,81.\nAvengers: Doomsday kom först i december.",
    },
    {
      type: "truefalse",
      text: "Zendaya var med i alla fyra av 2026 års mest inkomstbringande filmer.",
      emoji: "🌟",
      answer: false,
      explanation:
        "Hon var bara med i två av de fyra:\n" +
        "✅ 1. Spider-Man: Brand New Day\n✅ 2. The Odyssey\n❌ 3. Avengers: Doomsday\n❌ 4. Toy Story 5",
    },
    {
      type: "truefalse",
      text: "Zendaya har sagt att hon ska ”försvinna ett litet tag” efter alla sina filmer 2026.",
      emoji: "🫥",
      answer: true,
      explanation:
        "Hon sa det i en intervju i mars 2026: ”I'm disappearing for a little bit.”\n" +
        "Men helt borta blir hon inte: 2027 hörs hon i Shrek 5. 🧅",
    },
    {
      type: "quiz",
      text: "LISAN AL-GAIB! Vad betyder det i Dune?",
      emoji: "🏜️",
      options: ["Han som rider på sandmaskar", "Rösten från den yttre världen", "Öknens rättmätige kejsare", "Zendayas pojkvän"],
      answer: 1, // Rösten från den yttre världen
      explanation: "Det är fremenfolkets namn på en frälsare som ska komma från en annan värld.\nDune: Part Three hade premiär den 18 december, samma dag som Avengers: Doomsday.",
    },
    {
      type: "slider",
      text: "SpaceX gick till börsen i juni och slog världsrekord. Hur mycket pengar tog de in?",
      emoji: "💰",
      min: 50, max: 3000, step: 50, bigStep: 250,
      unit: "miljarder kr",
      answer: 750, // 75 miljarder dollar (ca 710 mdr kr), 85,7 med extraaktierna (ca 805 mdr kr)
      fullWithin: 50,
      halfPointsAt: 250,
      explanation: "Det gamla rekordet, oljejätten Saudi Aramcos från 2019, var ungefär en tredjedel så stort.\nBörsdebuten gjorde Elon Musk till världens första dollarbiljonär, åtminstone på papperet.",
    },
    {
      type: "quiz",
      text: "Sedan 1971 har forskare kartlagt drygt 260 000 strukturer av bland annat proteiner i labb. För fem år sedan började AI hjälpa till. Hur många har AI:n tagit fram sedan dess?",
      emoji: "🧬",
      options: ["2,6 miljoner", "26 miljoner", "2,6 miljarder", "260 miljoner"],
      answer: 3, // 260 miljoner
      explanation: "AI:n AlphaFold har förutsagt ungefär tusen gånger fler, och de är gratis att använda.\nNytt för 2026 är bland annat virusproteiner, för bättre beredskap mot pandemier.",
      time: 40,
    },
    {
      type: "quiz",
      text: "Strax före jul klarade SpaceX något som ingen lyckats med förut. Vad?",
      emoji: "🦾",
      options: ["De landade på månen baklänges", "De fångade båda delarna av en raket med jättearmar", "De skickade upp en julgran i omloppsbana", "De levererade en Tesla till rymden"],
      answer: 1, // Fångade båda delarna
      explanation: "Nedre delen kom tillbaka efter några minuter, den övre efter 14 varv runt jorden.\nKan allt återanvändas blir rymden mycket billigare, som att slippa slänga flygplanet efter varje resa.",
    },
    {
      type: "shake",
      text: "Skaka champagnen! Först med full flaska vinner",
      emoji: "🍾",
      duration: 10,
      fillSeconds: 5,
    },
    {
      type: "quiz",
      text: "Zara Larsson var Sveriges största artist 2026. Hur många länder uppträdde hon i under sin världsturné Midnight Sun Tour 2026?",
      emoji: "🎤",
      options: ["15", "29", "43", "22"],
      answer: 1, // 29
      explanation: "Hela turnén blev 100 konserter på fem kontinenter, från München 2025 till Bangkok 2026.\n(England och Skottland räknas var för sig.)",
      wager: true, // sista frågan: CASINO TIME
      category: "Svensk musik 🎤",
    },
  ],
};
