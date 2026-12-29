import { LyricLine, LyricWord } from '../types/hud';

/**
 * High-performance Romaji transliteration dictionary and parser for Japanese lyrics.
 * Transliterates Hiragana, Katakana, and high-frequency J-Pop / Anime Kanji
 * while strictly preserving word-level millisecond timestamps, punctuation, and casing.
 */

// Full Hiragana digraphs (Yōon & compounds)
const HIRAGANA_DIGRAPHS: Record<string, string> = {
  きゃ: 'kya', きゅ: 'kyu', きょ: 'kyo',
  ぎゃ: 'gya', ぎゅ: 'gyu', ぎょ: 'gyo',
  しゃ: 'sha', しゅ: 'shu', しょ: 'sho', しぇ: 'she',
  じゃ: 'ja', じゅ: 'ju', じょ: 'jo', じぇ: 'je',
  ちゃ: 'cha', ちゅ: 'chu', ちょ: 'cho', ちぇ: 'che',
  にゃ: 'nya', にゅ: 'nyu', にょ: 'nyo',
  ひゃ: 'hya', ひゅ: 'hyu', ひょ: 'hyo',
  びゃ: 'bya', びゅ: 'byu', びょ: 'byo',
  ぴゃ: 'pya', ぴゅ: 'pyu', ぴょ: 'pyo',
  みゃ: 'mya', みゅ: 'myu', みょ: 'myo',
  りゃ: 'rya', りゅ: 'ryu', りょ: 'ryo',
  ふぁ: 'fa', ふぃ: 'fi', ふぇ: 'fe', ふぉ: 'fo',
  てぃ: 'ti', でぃ: 'di', とぅ: 'tu', どぅ: 'du',
  うぃ: 'wi', うぇ: 'we', うぉ: 'wo',
};

// Full Katakana digraphs & modern loanwords
const KATAKANA_DIGRAPHS: Record<string, string> = {
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo',
  ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  シャ: 'sha', シュ: 'shu', ショ: 'sho', シェ: 'she',
  ジャ: 'ja', ジュ: 'ju', ジョ: 'jo', ジェ: 'je',
  チャ: 'cha', チュ: 'chu', チョ: 'cho', チェ: 'che',
  ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo',
  ビャ: 'bya', ビュ: 'byu', ビョ: 'byo',
  ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo',
  ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo',
  ファ: 'fa', フィ: 'fi', フェ: 'fe', フォ: 'fo', フュ: 'fyu',
  ティ: 'ti', ディ: 'di', トゥ: 'tu', ドゥ: 'du',
  ウィ: 'wi', ウェ: 'we', ウォ: 'wo',
  ヴァ: 'va', ヴィ: 'vi', ヴェ: 've', ヴォ: 'vo', ヴ: 'vu',
  ツァ: 'tsa', ツィ: 'tsi', ツェ: 'tse', ツォ: 'tso',
  クィ: 'kwi', クェ: 'kwe',
};

// Single Hiragana
const HIRAGANA_SINGLES: Record<string, string> = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ブ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o',
  ゃ: 'ya', ゅ: 'yu', ょ: 'yo', ゎ: 'wa',
};

// Single Katakana
const KATAKANA_SINGLES: Record<string, string> = {
  ア: 'a', イ: 'i', ウ: 'u', エ: 'e', オ: 'o',
  カ: 'ka', キ: 'ki', ク: 'ku', ケ: 'ke', コ: 'ko',
  サ: 'sa', シ: 'shi', ス: 'su', セ: 'se', ソ: 'so',
  タ: 'ta', チ: 'chi', ツ: 'tsu', テ: 'te', ト: 'to',
  ナ: 'na', ニ: 'ni', ヌ: 'nu', ネ: 'ne', ノ: 'no',
  ハ: 'ha', ヒ: 'hi', フ: 'fu', ヘ: 'he', ホ: 'ho',
  マ: 'ma', ミ: 'mi', ム: 'mu', メ: 'me', モ: 'mo',
  ヤ: 'ya', ユ: 'yu', ヨ: 'yo',
  ラ: 'ra', リ: 'ri', ル: 'ru', レ: 're', ロ: 'ro',
  ワ: 'wa', ヲ: 'o', ン: 'n',
  ガ: 'ga', ギ: 'gi', グ: 'gu', ゲ: 'ge', ゴ: 'go',
  ザ: 'za', ジ: 'ji', ず: 'zu', ゼ: 'ze', ゾ: 'zo',
  ダ: 'da', ヂ: 'ji', ヅ: 'zu', デ: 'de', ド: 'do',
  バ: 'ba', ビ: 'bi', ブ: 'bu', ベ: 'be', ボ: 'bo',
  パ: 'pa', ピ: 'pi', プ: 'pu', ペ: 'pe', ポ: 'po',
  ァ: 'a', ィ: 'i', ゥ: 'u', ェ: 'e', ォ: 'o',
  ャ: 'ya', ュ: 'yu', ョ: 'yo', ヮ: 'wa',
};

// Japanese punctuation mapped to standard clean Latin punctuation
const JP_PUNCTUATION: Record<string, string> = {
  '、': ', ',
  '。': '. ',
  '「': '"',
  '」': '"',
  '『': '"',
  '』': '"',
  '【': '[',
  '】': ']',
  '（': '(',
  '）': ')',
  '・': ' • ',
  '〜': '~',
  '～': '~',
  '！': '! ',
  '？': '? ',
};

// Comprehensive J-Pop & Anime Kanji vocabulary and verbal compounds
// Matched longest-string-first so longer compounds always take precedence over isolated kanji
const KANJI_VOCABULARY: [string, string][] = [
  // Multi-word lyrical expressions & famous titles
  ['残酷な天使のように', 'zankoku na tenshi no you ni'],
  ['少年よ神話になれ', 'shounen yo shinwa ni nare'],
  ['神話になれ', 'shinwa ni nare'],
  ['少年よ', 'shounen yo'],
  ['神話', 'shinwa'],
  ['心を開いて', 'kokoro o hiraite'],
  ['世界が終わるまでは', 'sekai ga owaru made wa'],
  ['終わるまでは', 'owaru made wa'],
  ['走り出した 思いが今でも', 'hashiridashita omoi ga ima demo'],
  ['走り出した', 'hashiridashita'],
  ['走り出す', 'hashiridasu'],
  ['走り出し', 'hashiridashi'],
  ['思いが今でも', 'omoi ga ima demo'],
  ['思いが', 'omoi ga'],
  ['想いが', 'omoi ga'],
  ['君と夏の終わり 将来の夢', 'kimi to natsu no owari shourai no yume'],
  ['夏の終わり', 'natsu no owari'],
  ['将来の夢', 'shourai no yume'],
  ['将来', 'shourai'],
  ['大きな希望 忘れない', 'ookina kibou wasurenai'],
  ['大きな希望', 'ookina kibou'],
  ['大きな', 'ookina'],
  ['大きく', 'ookiku'],
  ['希望', 'kibou'],
  ['忘れないで', 'wasurenaide'],
  ['忘れない', 'wasurenai'],
  ['10年後の8月 また出会えるのを 信じて', '10 nengo no 8 gatsu mata deaeru no o shinjite'],
  ['10年後の8月', '10 nengo no 8 gatsu'],
  ['10年後', '10 nengo'],
  ['8月', '8 gatsu'],
  ['八月', 'hachigatsu'],
  ['また出会えるのを', 'mata deaeru no o'],
  ['出会えるのを', 'deaeru no o'],
  ['出会える', 'deaeru'],
  ['出会えた', 'deaeta'],
  ['出会い', 'deai'],
  ['出会う', 'deau'],
  ['最高の思い出を…', 'saikou no omoide o...'],
  ['最高の思い出を', 'saikou no omoide o'],
  ['最高の思い出', 'saikou no omoide'],
  ['最高の', 'saikou no'],
  ['最高', 'saikou'],
  ['悲しいことも 嬉しいことも', 'kanashii koto mo ureshii koto mo'],
  ['悲しいことも', 'kanashii koto mo'],
  ['嬉しいことも', 'ureshii koto mo'],
  ['悲しい', 'kanashii'],
  ['嬉しい', 'ureshii'],
  ['夜空に咲く花', 'yozora ni saku hana'],
  ['咲く花', 'saku hana'],
  ['打ち上げ花火下から見るか横から見るか', 'uchiage hanabi shita kara miru ka yoko kara miru ka'],
  ['打ち上げ花火', 'uchiage hanabi'],
  ['下から見るか', 'shita kara miru ka'],
  ['横から見るか', 'yoko kara miru ka'],
  ['下から見る', 'shita kara miru'],
  ['横から見る', 'yoko kara miru'],
  ['下から', 'shita kara'],
  ['横から', 'yoko kara'],
  ['見るか', 'miru ka'],
  ['何度でも立ち上がるよ', 'nando demo tachiagaru yo'],
  ['何度でも', 'nando demo'],
  ['立ち上がるよ', 'tachiagaru yo'],
  ['立ち上がる', 'tachiagaru'],
  ['立ち上がり', 'tachiagari'],
  ['立ち上がって', 'tachiagatte'],
  ['立ち上がった', 'tachiagatta'],
  ['君の笑顔が見たいから', 'kimi no egao ga mitai kara'],
  ['笑顔が見たいから', 'egao ga mitai kara'],
  ['見たいから', 'mitai kara'],
  ['笑顔が', 'egao ga'],
  ['笑顔', 'egao'],
  ['見たい', 'mitai'],
  ['静寂を切り裂いて', 'seijaku o kirisaite'],
  ['静寂を', 'seijaku o'],
  ['静寂', 'seijaku'],
  ['切り裂いて', 'kirisaite'],
  ['切り裂く', 'kirisaku'],
  ['運命の歯車が回り出す', 'unmei no haguruma ga mawaridasu'],
  ['運命の歯車', 'unmei no haguruma'],
  ['運命の', 'unmei no'],
  ['運命', 'unmei'],
  ['歯車が回り出す', 'haguruma ga mawaridasu'],
  ['歯車が', 'haguruma ga'],
  ['歯車', 'haguruma'],
  ['回り出す', 'mawaridasu'],
  ['回り出し', 'mawaridashi'],
  ['回り出した', 'mawaridashita'],
  ['届かない声が響く', 'todokanai koe ga hibiku'],
  ['届かない声', 'todokanai koe'],
  ['声が響く', 'koe ga hibiku'],
  ['響き渡る', 'hibikiwataru'],
  ['響く', 'hibiku'],
  ['響いて', 'hibiite'],
  ['どんな時もそばにいて', 'donna toki mo soba ni ite'],
  ['どんな時も', 'donna toki mo'],
  ['どんな時', 'donna toki'],
  ['そばにいて', 'soba ni ite'],
  ['そばにいる', 'soba ni iru'],
  ['そばに', 'soba ni'],
  ['抱きしめた温もり', 'dakishimeta nukumori'],
  ['抱きしめた', 'dakishimeta'],
  ['温もり', 'nukumori'],
  ['残酷な天使のテーゼ', 'zankoku na tenshi no teeze'],
  ['君の知らない物語', 'kimi no shiranai monogatari'],
  ['夜に駆ける', 'yoru ni kakeru'],
  ['駆け抜けて', 'kakenukete'],
  ['駆け抜ける', 'kakenukeru'],
  ['駆けて', 'kakete'],
  ['駆ける', 'kakeru'],
  ['廻廻奇譚', 'kaikaikitan'],
  ['打上花火', 'uchiage hanabi'],
  ['前前前世', 'zenzenzense'],
  ['青のすみか', 'ao no sumika'],
  ['なんでもないや', 'nandemonaiya'],
  ['ただ君に晴れ', 'tada kimi ni hare'],
  ['紅蓮華', 'gurenge'],
  ['怪物', 'kaibutsu'],
  ['白日', 'hakujitsu'],
  ['群青', 'gunjou'],
  ['何気ない日常', 'nanigenai nichijou'],
  ['何気ない', 'nanigenai'],
  ['何気なく', 'nanigenaku'],
  ['日常', 'nichijou'],
  ['東京の街', 'toukyou no machi'],
  ['東京', 'toukyou'],
  ['青い空の下で', 'aoi sora no shita de'],
  ['空の下で', 'sora no shita de'],
  ['空の下', 'sora no shita'],
  ['の下で', 'no shita de'],
  ['の下に', 'no shita ni'],
  ['の下', 'no shita'],
  ['下で', 'shita de'],
  ['下に', 'shita ni'],
  ['君の手を握りしめて', 'kimi no te o nigirishimete'],
  ['手を握りしめて', 'te o nigirishimete'],
  ['手を握って', 'te o nigitte'],
  ['握りしめて', 'nigirishimete'],
  ['握りしめ', 'nigirishime'],
  ['握って', 'nigitte'],
  ['握る', 'nigiru'],
  ['握った', 'nigitta'],
  ['涙が溢れ出そう', 'namida ga afuredasou'],
  ['溢れ出そう', 'afuredasou'],
  ['溢れ出す', 'afuredasu'],
  ['溢れ出る', 'afurederu'],
  ['いつかきっと届くはず', 'itsuka kitto todoku hazu'],
  ['届くはず', 'todoku hazu'],
  ['はず', 'hazu'],
  ['いつかきっと', 'itsuka kitto'],
  ['いつか', 'itsuka'],
  ['きっと', 'kitto'],
  ['ずっと', 'zutto'],
  ['もっと', 'motto'],
  ['いつも', 'itsumo'],
  ['季節が巡る', 'kisetsu ga meguru'],
  ['季節は巡る', 'kisetsu wa meguru'],
  ['季節', 'kisetsu'],
  ['巡り会う', 'meguriau'],
  ['巡り逢い', 'meguriai'],
  ['巡り会い', 'meguriai'],
  ['巡る', 'meguru'],
  ['巡って', 'megutte'],
  ['巡った', 'megutta'],
  ['雨が降る', 'ame ga furu'],
  ['雨が降り', 'ame ga furi'],
  ['雨が', 'ame ga'],
  ['降り出す', 'furidasu'],
  ['降り注ぐ', 'furisosogu'],
  ['降る', 'furu'],
  ['降って', 'futte'],
  ['降った', 'futta'],
  ['降らない', 'furanai'],
  ['桜の花びら', 'sakura no hanabira'],
  ['花びら', 'hanabira'],
  ['桜', 'sakura'],
  ['気付いて', 'kizuite'],
  ['気付く', 'kizuku'],
  ['気付いた', 'kizuita'],
  ['気づいて', 'kizuite'],
  ['気づく', 'kizuku'],
  ['気持ち', 'kimochi'],
  ['気分', 'kibun'],
  ['気配', 'kehai'],
  ['天気', 'tenki'],
  ['勇気', 'yuuki'],
  ['元気', 'genki'],
  ['街並み', 'machinami'],
  ['足音', 'ashioto'],
  ['足跡', 'ashiato'],
  ['微笑み', 'hohoemi'],
  ['微笑んで', 'hohoende'],
  ['微笑む', 'hohoemu'],
  ['胸の奥', 'mune no oku'],
  ['心の奥', 'kokoro no oku'],
  ['瞳の奥', 'hitomi no oku'],
  ['手のひら', 'te no hira'],
  ['指先', 'yubisaki'],
  ['足元', 'ashimoto'],
  ['横顔', 'yokogao'],
  ['夕焼け', 'yuuyake'],
  ['夕暮れ', 'yuugure'],
  ['朝焼け', 'asayake'],
  ['夜明け', 'yoake'],
  ['真夜中', 'mayonaka'],
  ['道標', 'michishirube'],
  ['一筋', 'hitosuji'],
  ['一人きり', 'hitorikiri'],
  ['独りきり', 'hitorikiri'],
  ['二人きり', 'futarikiri'],
  ['二度と', 'nidoto'],
  ['一度だけ', 'ichido dake'],
  ['何度も', 'nandomo'],
  ['誰より', 'dare yori'],
  ['誰よりも', 'dare yorimo'],
  ['何より', 'nani yori'],
  ['何よりも', 'nani yorimo'],
  ['どこへも', 'doko e mo'],
  ['どこまでも', 'doko mademo'],
  ['いつまでも', 'itsu mademo'],
  ['今でも', 'ima demo'],
  ['これからも', 'kore kara mo'],
  ['それから', 'sore kara'],
  ['あれから', 'are kara'],
  ['だからこそ', 'dakara koso'],
  ['どうしても', 'doushitemo'],
  ['どうして', 'doushite'],
  ['何故', 'naze'],
  ['手を繋ごう', 'te o tsunagou'],
  ['手を伸ばして', 'te o nobashite'],
  ['抱きしめて', 'dakishimete'],
  ['抱きしめる', 'dakishimeru'],
  ['抱きしめた', 'dakishimeta'],
  ['思い出して', 'omoidashite'],
  ['忘れないで', 'wasurenaide'],
  ['忘れない', 'wasurenai'],
  ['君が好き', 'kimi ga suki'],
  ['愛してる', 'aishiteru'],
  ['愛して', 'aishite'],
  ['大好き', 'daisuki'],
  ['大嫌い', 'daikirai'],
  ['ありがとう', 'arigatou'],
  ['さようなら', 'sayounara'],
  ['ごめんね', 'gomen ne'],
  ['大丈夫', 'daijoubu'],
  ['嘘つき', 'usotsuki'],
  ['茜色', 'akaneiro'],
  ['琥珀色', 'kohakuiro'],
  ['虹色', 'nijiiro'],
  ['色彩', 'shikisai'],

  // Common particles with nouns / pronouns (wa / o / e pronunciation)
  ['私は', 'watashi wa'],
  ['君は', 'kimi wa'],
  ['僕らは', 'bokura wa'],
  ['僕達は', 'bokutachi wa'],
  ['俺は', 'ore wa'],
  ['貴方は', 'anata wa'],
  ['あなたは', 'anata wa'],
  ['誰かは', 'dareka wa'],
  ['誰もが', 'daremo ga'],
  ['恋は', 'koi wa'],
  ['愛は', 'ai wa'],
  ['夢は', 'yume wa'],
  ['世界は', 'sekai wa'],
  ['心は', 'kokoro wa'],
  ['夜は', 'yoru wa'],
  ['今日は', 'kyou wa'],
  ['明日は', 'ashita wa'],
  ['今夜は', 'konya wa'],
  ['涙は', 'namida wa'],
  ['声は', 'koe wa'],
  ['光は', 'hikari wa'],
  ['風は', 'kaze wa'],
  ['空は', 'sora wa'],
  ['言葉は', 'kotoba wa'],
  ['君へ', 'kimi e'],
  ['空へ', 'sora e'],
  ['未来へ', 'mirai e'],
  ['彼方へ', 'kanata e'],
  ['何処へ', 'doko e'],
  ['明日へ', 'ashita e'],
  ['宇宙へ', 'uchuu e'],
  ['愛を', 'ai o'],
  ['夢を', 'yume o'],
  ['手を', 'te o'],
  ['声を', 'koe o'],
  ['涙を', 'namida o'],
  ['光を', 'hikari o'],
  ['心を', 'kokoro o'],
  ['君を', 'kimi o'],
  ['僕を', 'boku o'],
  ['私を', 'watashi o'],
  ['明日を', 'ashita o'],
  ['未来を', 'mirai o'],
  ['世界を', 'sekai o'],
  ['星空を', 'hoshizora o'],
  ['夜空を', 'yozora o'],
  ['青空を', 'aozora o'],
  ['想いを', 'omoi o'],
  ['思いを', 'omoi o'],
  ['温もりを', 'nukumori o'],
  ['祈りを', 'inori o'],
  ['誓いを', 'chikai o'],
  ['奇跡を', 'kiseki o'],
  ['約束を', 'yakusoku o'],
  ['記憶を', 'kioku o'],
  ['自由を', 'jiyuu o'],

  // Particle combinations
  ['には', 'ni wa'],
  ['では', 'de wa'],
  ['とは', 'to wa'],
  ['からは', 'kara wa'],
  ['までは', 'made wa'],
  ['へは', 'e wa'],

  // High-frequency verbs with okurigana & inflections
  ['伝えたい', 'tsutaetai'],
  ['伝える', 'tsutaeru'],
  ['伝えて', 'tsutaete'],
  ['伝えた', 'tsutaeta'],
  ['届かない', 'todokanai'],
  ['届いて', 'todoite'],
  ['届く', 'todoku'],
  ['届け', 'todoke'],
  ['届いた', 'todoita'],
  ['想い', 'omoi'],
  ['思い', 'omoi'],
  ['思い出', 'omoide'],
  ['思う', 'omou'],
  ['思って', 'omotte'],
  ['思えば', 'omoeba'],
  ['思った', 'omotta'],
  ['好き', 'suki'],
  ['信じてる', 'shinjiteru'],
  ['信じる', 'shinjiru'],
  ['信じて', 'shinjite'],
  ['信じたい', 'shinjitai'],
  ['感じてる', 'kanjiteru'],
  ['感じる', 'kanjiru'],
  ['感じて', 'kanjite'],
  ['泣いて', 'naite'],
  ['泣く', 'naku'],
  ['泣いた', 'naita'],
  ['泣かないで', 'nakanaide'],
  ['笑って', 'waratte'],
  ['笑う', 'warau'],
  ['笑った', 'waratta'],
  ['笑おう', 'waraou'],
  ['歩き出す', 'arukidasu'],
  ['歩いて', 'aruite'],
  ['歩く', 'aruku'],
  ['歩こう', 'arukou'],
  ['走り出す', 'hashiridasu'],
  ['走って', 'hashitte'],
  ['走る', 'hashiru'],
  ['走ろう', 'hashirou'],
  ['叫ぶよ', 'sakebu yo'],
  ['叫んで', 'sakende'],
  ['叫ぶ', 'sakebu'],
  ['叫び', 'sakebi'],
  ['見上げて', 'miagete'],
  ['見上げる', 'miageru'],
  ['見つめて', 'mitsumete'],
  ['見つめる', 'mitsumeru'],
  ['見えない', 'mienai'],
  ['見える', 'mieru'],
  ['見てる', 'miteru'],
  ['見て', 'mite'],
  ['見た', 'mita'],
  ['聞かせて', 'kikasete'],
  ['聞こえる', 'kikoeru'],
  ['聞こえない', 'kikoenai'],
  ['聞いて', 'kiite'],
  ['聞く', 'kiku'],
  ['話して', 'hanashite'],
  ['話す', 'hanasu'],
  ['話そう', 'hanasou'],
  ['話した', 'hanashita'],
  ['歌って', 'utatte'],
  ['歌う', 'utau'],
  ['歌おう', 'utaou'],
  ['歌えば', 'utaeba'],
  ['踊って', 'odotte'],
  ['踊る', 'odoru'],
  ['踊ろう', 'odorou'],
  ['光る', 'hikaru'],
  ['輝いて', 'kagayaite'],
  ['輝く', 'kagayaku'],
  ['輝け', 'kagayake'],
  ['眠れない', 'nemurenai'],
  ['眠って', 'nemutte'],
  ['眠る', 'nemuru'],
  ['消えない', 'kienai'],
  ['消えて', 'kiete'],
  ['消える', 'kieru'],
  ['消して', 'keshite'],
  ['忘れて', 'wasurete'],
  ['忘れた', 'wasureta'],
  ['忘れる', 'wasureru'],
  ['会いたいよ', 'aitai yo'],
  ['会いたい', 'aitai'],
  ['会えた', 'aeta'],
  ['会える', 'aeru'],
  ['会いに', 'ai ni'],
  ['会って', 'atte'],
  ['会う', 'au'],
  ['行こう', 'ikou'],
  ['行かない', 'ikanai'],
  ['行って', 'itte'],
  ['行けば', 'ikeba'],
  ['行く', 'iku'],
  ['来ない', 'konai'],
  ['来て', 'kite'],
  ['来る', 'kuru'],
  ['言えない', 'ienai'],
  ['言って', 'itte'],
  ['言った', 'itta'],
  ['言う', 'iu'],
  ['生きてる', 'ikiteru'],
  ['生きて', 'ikite'],
  ['生きる', 'ikiru'],
  ['生きたい', 'ikitai'],
  ['死んで', 'shinde'],
  ['死ぬ', 'shinu'],
  ['咲いて', 'saite'],
  ['咲く', 'saku'],
  ['咲いた', 'saita'],
  ['散って', 'chitte'],
  ['散る', 'chiru'],
  ['散った', 'chitta'],
  ['鳴り響く', 'narihibiku'],
  ['鳴って', 'natte'],
  ['鳴る', 'naru'],
  ['響いて', 'hibiite'],
  ['響け', 'hibike'],
  ['響く', 'hibiku'],
  ['壊れて', 'kowarete'],
  ['壊れる', 'kowareru'],
  ['壊して', 'kowashite'],
  ['壊す', 'kowasu'],
  ['探して', 'sagashite'],
  ['探す', 'sagasu'],
  ['探そう', 'sagasou'],
  ['迷って', 'mayotte'],
  ['迷う', 'mayou'],
  ['迷い', 'mayoi'],
  ['照らして', 'terashite'],
  ['照らす', 'terasu'],
  ['包んで', 'tsutsunde'],
  ['包む', 'tsutsumu'],
  ['抱いて', 'daite'],
  ['抱く', 'daku'],
  ['触れて', 'furete'],
  ['触れる', 'fureru'],
  ['越えて', 'koete'],
  ['越える', 'koeru'],
  ['超えて', 'koete'],
  ['超える', 'koeru'],
  ['描いて', 'egaite'],
  ['描く', 'egaku'],
  ['救って', 'sukutte'],
  ['救う', 'sukuu'],
  ['変えて', 'kaete'],
  ['変える', 'kaeru'],
  ['変わって', 'kawatte'],
  ['変わる', 'kawaru'],
  ['奪って', 'ubatte'],
  ['奪う', 'ubau'],
  ['隠れて', 'kakurete'],
  ['隠す', 'kakusu'],
  ['求めて', 'motomete'],
  ['求める', 'motomeru'],
  ['落ちて', 'ochite'],
  ['落ちる', 'ochiru'],
  ['落とす', 'otosu'],
  ['飛んで', 'tonde'],
  ['飛び立つ', 'tobitatsu'],
  ['飛ぶ', 'tobu'],
  ['泳いで', 'oyoide'],
  ['泳ぐ', 'oyogu'],
  ['始まって', 'hajimatte'],
  ['始まる', 'hajimaru'],
  ['始める', 'hajimeru'],
  ['始まり', 'hajimari'],
  ['終わって', 'owatte'],
  ['終わる', 'owaru'],
  ['終わり', 'owari'],
  ['続いて', 'tsudzuite'],
  ['続く', 'tsudzuku'],
  ['続ける', 'tsudzukeru'],
  ['開いて', 'hiraite'],
  ['開く', 'hiraku'],
  ['閉じて', 'tojite'],
  ['閉じる', 'tojiru'],
  ['止まって', 'tomatte'],
  ['止まる', 'tomaru'],
  ['止めて', 'tomete'],
  ['止める', 'tomeru'],
  ['知らない', 'shiranai'],
  ['知って', 'shitte'],
  ['知る', 'shiru'],
  ['分からない', 'wakaranai'],
  ['分かって', 'wakatte'],
  ['分かる', 'wakaru'],
  ['解らない', 'wakaranai'],
  ['解って', 'wakatte'],
  ['解る', 'wakaru'],
  ['誓って', 'chikatte'],
  ['誓う', 'chikau'],
  ['祈って', 'inotte'],
  ['祈る', 'inoru'],
  ['願って', 'negatte'],
  ['願う', 'negau'],
  ['揺れて', 'yurete'],
  ['揺れる', 'yureru'],
  ['溢れて', 'afurete'],
  ['溢れる', 'afureru'],
  ['重なって', 'kasanatte'],
  ['重なる', 'kasanaru'],
  ['繋いで', 'tsunaide'],
  ['繋ぐ', 'tsunagu'],
  ['繋がる', 'tsunagaru'],
  ['待って', 'matte'],
  ['待った', 'matta'],
  ['待つ', 'matsu'],
  ['待て', 'mate'],
  ['持って', 'motte'],
  ['持った', 'motta'],
  ['持つ', 'motsu'],
  ['立って', 'tatte'],
  ['立った', 'tatta'],
  ['立つ', 'tatsu'],

  // Adjectives & Qualities
  ['美しい', 'utsukushii'],
  ['優しい', 'yasashii'],
  ['悲しい', 'kanashii'],
  ['寂しい', 'sabishii'],
  ['嬉しい', 'ureshii'],
  ['苦しい', 'kurushii'],
  ['痛い', 'itai'],
  ['切ない', 'setsunai'],
  ['儚い', 'hakanai'],
  ['冷たい', 'tsumetai'],
  ['温かい', 'atatakai'],
  ['暖かい', 'atatakai'],
  ['眩しい', 'mabushii'],
  ['青い', 'aoi'],
  ['赤い', 'akai'],
  ['白い', 'shiroi'],
  ['黒い', 'kuroi'],
  ['暗い', 'kurai'],
  ['明るい', 'akarui'],
  ['高い', 'takai'],
  ['深い', 'fukai'],
  ['遠い', 'tooi'],
  ['近い', 'chikai'],
  ['強い', 'tsuyoi'],
  ['弱い', 'yowai'],
  ['新しい', 'atarashii'],
  ['古い', 'furui'],
  ['甘い', 'amai'],
  ['重い', 'omoi'],
  ['軽い', 'karui'],
  ['長い', 'nagai'],
  ['短い', 'mijikai'],
  ['早い', 'hayai'],
  ['速い', 'hayai'],
  ['遅い', 'osoi'],
  ['温もり', 'nukumori'],
  ['優しさ', 'yasashisa'],
  ['静けさ', 'shizukesa'],
  ['悲しみ', 'kanashimi'],
  ['苦しみ', 'kurushimi'],
  ['痛み', 'itami'],
  ['強さ', 'tsuyosa'],
  ['弱さ', 'yowasa'],
  ['儚さ', 'hakanasa'],
  ['愛しさ', 'itoshisa'],
  ['恋しさ', 'koishisa'],
  ['眩しさ', 'mabushisa'],
  ['恋しくて', 'koishikute'],
  ['愛しくて', 'itoshikute'],

  // High-frequency nouns & lyrical compounds
  ['運命', 'unmei'],
  ['永遠', 'eien'],
  ['笑顔', 'egao'],
  ['奇跡', 'kiseki'],
  ['希望', 'kibou'],
  ['記憶', 'kioku'],
  ['約束', 'yakusoku'],
  ['理由', 'riyuu'],
  ['未来', 'mirai'],
  ['世界', 'sekai'],
  ['瞬間', 'shunkan'],
  ['時間', 'jikan'],
  ['魔法', 'mahou'],
  ['秘密', 'himitsu'],
  ['孤独', 'kodoku'],
  ['自由', 'jiyuu'],
  ['平和', 'heiwa'],
  ['勇気', 'yuuki'],
  ['絆', 'kizuna'],
  ['鼓動', 'kodou'],
  ['感情', 'kanjou'],
  ['真実', 'shinjitsu'],
  ['現実', 'genjitsu'],
  ['幻想', 'gensou'],
  ['景色', 'keshiki'],
  ['太陽', 'taiyou'],
  ['月光', 'gekkou'],
  ['夜空', 'yozora'],
  ['星空', 'hoshizora'],
  ['青空', 'aozora'],
  ['宇宙', 'uchuu'],
  ['銀河', 'ginga'],
  ['言葉', 'kotoba'],
  ['今日', 'kyou'],
  ['明日', 'ashita'],
  ['昨日', 'kinou'],
  ['今夜', 'konya'],
  ['毎日', 'mainichi'],
  ['毎晩', 'maiban'],
  ['夜明け', 'yoake'],
  ['夕暮れ', 'yuugure'],
  ['季節', 'kisetsu'],
  ['本当', 'hontou'],
  ['仲間', 'nakama'],
  ['友達', 'tomodachi'],
  ['最初', 'saisho'],
  ['最後', 'saigo'],
  ['両手', 'ryoute'],
  ['自分', 'jibun'],
  ['少女', 'shoujo'],
  ['少年', 'shounen'],
  ['幸せ', 'shiawase'],
  ['吐息', 'toiki'],
  ['視線', 'shisen'],
  ['宿命', 'shukumei'],
  ['革命', 'kakumei'],
  ['情熱', 'jounetsu'],
  ['限界', 'genkai'],
  ['満月', 'mangetsu'],
  ['地球', 'chikyuu'],
  ['天使', 'tenshi'],
  ['悪魔', 'akuma'],
  ['残酷', 'zankoku'],
  ['歴史', 'rekishi'],
  ['物語', 'monogatari'],
  ['心音', 'shin\'on'],
  ['生命', 'seimei'],
  ['呼吸', 'kokyuu'],
  ['存在', 'sonzai'],
  ['涙声', 'namidagoe'],
  ['歌声', 'utagoe'],
  ['足音', 'ashioto'],
  ['面影', 'omokage'],
  ['影法師', 'kageboushi'],
  ['黄昏', 'tasogare'],
  ['黎明', 'reimei'],
  ['静寂', 'seijaku'],
  ['混沌', 'konton'],
  ['輪廻', 'rinne'],
  ['残像', 'zanzou'],
  ['微熱', 'binetsu'],
  ['純情', 'junjou'],
  ['微風', 'soyo kaze'],
  ['初恋', 'hatsukoi'],
  ['奇跡', 'kiseki'],

  // Pronouns
  ['一人', 'hitori'],
  ['二人', 'futari'],
  ['貴方', 'anata'],
  ['あなた', 'anata'],
  ['お前', 'omae'],
  ['僕ら', 'bokura'],
  ['俺ら', 'orera'],
  ['私達', 'watashitachi'],
  ['君達', 'kimitachi'],
  ['彼ら', 'karera'],
  ['誰か', 'dareka'],
  ['誰も', 'daremo'],
  ['彼女', 'kanojo'],
  ['彼氏', 'kareshi'],

  // Nature, elements, and lyrical nouns
  ['花火', 'hanabi'],
  ['桜', 'sakura'],
  ['翼', 'tsubasa'],
  ['瞳', 'hitomi'],
  ['心', 'kokoro'],
  ['命', 'inochi'],
  ['声', 'koe'],
  ['手', 'te'],
  ['涙', 'namida'],
  ['光', 'hikari'],
  ['風', 'kaze'],
  ['空', 'sora'],
  ['海', 'umi'],
  ['雨', 'ame'],
  ['雪', 'yuki'],
  ['花', 'hana'],
  ['夢', 'yume'],
  ['愛', 'ai'],
  ['恋', 'koi'],
  ['夜', 'yoru'],
  ['朝', 'asa'],
  ['星', 'hoshi'],
  ['月', 'tsuki'],
  ['道', 'michi'],
  ['胸', 'mune'],
  ['指', 'yubi'],
  ['唇', 'kuchibiru'],
  ['髪', 'kami'],
  ['頬', 'hoo'],
  ['肩', 'kata'],
  ['背中', 'senaka'],
  ['体', 'karada'],
  ['音', 'oto'],
  ['歌', 'uta'],
  ['色', 'iro'],
  ['影', 'kage'],
  ['鳥', 'tori'],
  ['森', 'mori'],
  ['木', 'ki'],
  ['波', 'nami'],
  ['雲', 'kumo'],
  ['砂', 'suna'],
  ['虹', 'niji'],
  ['火', 'hi'],
  ['炎', 'honoo'],
  ['雷', 'ikazuchi'],
  ['川', 'kawa'],
  ['街', 'machi'],
  ['窓', 'mado'],
  ['扉', 'tobira'],
  ['鍵', 'kagi'],
  ['鏡', 'kagami'],
  ['時計', 'tokei'],
  ['針', 'hari'],
  ['線', 'sen'],
  ['地図', 'chizu'],
  ['手紙', 'tegami'],
  ['名前', 'namae'],
  ['神', 'kami'],
  ['私', 'watashi'],
  ['僕', 'boku'],
  ['君', 'kimi'],
  ['俺', 'ore'],
  ['彼', 'kare'],
  ['奴', 'yatsu'],
  ['春', 'haru'],
  ['夏', 'natsu'],
  ['秋', 'aki'],
  ['冬', 'fuyu'],
  ['今', 'ima'],
  ['昔', 'mukashi'],
  ['何', 'nani'],
  ['どこ', 'doko'],
  ['ここ', 'koko'],
  ['そこ', 'soko'],

  // Numbers
  ['一つ', 'hitotsu'],
  ['二つ', 'futatsu'],
  ['三つ', 'mittsu'],
  ['四つ', 'yottsu'],
  ['五つ', 'itsutsu'],
  ['一', 'ichi'],
  ['二', 'ni'],
  ['三', 'san'],
  ['四', 'yon'],
  ['五', 'go'],
  ['六', 'roku'],
  ['七', 'nana'],
  ['八', 'hachi'],
  ['九', 'kyuu'],
  ['十', 'juu'],
  ['百', 'hyaku'],
  ['千', 'sen'],
  ['万', 'man'],
  ['億', 'oku'],
];

// Fallback single kanji phonetic map to ensure NO raw Kanji glyphs are left untransliterated
const SINGLE_KANJI_MAP: Record<string, string> = {
  // High-frequency lyrical verbs & actions
  走: 'hashi', 歩: 'aru', 駆: 'kake', 飛: 'to', 跳: 'to', 舞: 'ma', 踊: 'odo',
  見: 'mi', 視: 'mi', 観: 'mi', 聞: 'ki', 聴: 'ki', 言: 'i', 語: 'kata', 話: 'hana',
  歌: 'uta', 叫: 'sake', 泣: 'na', 笑: 'wara', 呼: 'yo', 答: 'kota', 鳴: 'na', 響: 'hibi',
  立: 'ta', 座: 'suwa', 眠: 'nemu', 起: 'oki', 覚: 'obo', 生: 'i', 死: 'shi', 逝: 'yu',
  行: 'i', 来: 'ki', 帰: 'kae', 戻: 'modo', 届: 'todo', 追: 'o', 逃: 'nige', 避: 'sake',
  消: 'ki', 燃: 'mo', 照: 'tera', 輝: 'kagaya', 咲: 'sa', 散: 'chi', 枯: 'kare', 揺: 'yure',
  抱: 'daki', 握: 'nigiri', 繋: 'tsuna', 結: 'musu', 離: 'hana', 放: 'hana', 捨: 'sute', 拾: 'hiro',
  待: 'ma', 止: 'toma', 触: 'fure', 撫: 'nade', 壊: 'kowa', 祈: 'ino', 願: 'nega', 誓: 'chika',
  信: 'shin', 疑: 'utaga', 迷: 'mayo', 導: 'michibi', 守: 'mamo', 救: 'suku', 助: 'tasu', 癒: 'iya',
  傷: 'kizu', 忘: 'wasu', 探: 'saga', 出: 'de', 入: 'hai', 開: 'hira',
  閉: 'to', 始: 'haji', 終: 'owa', 切: 'kiri', 裂: 'sa', 紡: 'tsumu', 縫: 'nui',
  織: 'ori', 描: 'ega', 染: 'some', 巡: 'megu', 回: 'mawa', 溢: 'afure',
  沈: 'shizu', 浮: 'uka', 溶: 'toke', 凍: 'koo', 降: 'fu', 曇: 'kumo', 晴: 'hare',
  吹: 'fuki', 芽: 'me', 萌: 'moe', 育: 'soda',

  // Emotions, minds, sensory
  愛: 'ai', 恋: 'koi', 夢: 'yume', 想: 'omoi', 思: 'omoi', 心: 'kokoro', 胸: 'mune',
  情: 'jou', 魂: 'tamashii', 念: 'nen', 意: 'i', 志: 'kokorozashi', 望: 'nozomi', 希: 'kibou',
  幸: 'shiawase', 福: 'fuku', 喜: 'yorokobi', 嬉: 'ureshii',
  悲: 'kanashii', 哀: 'ai', 涙: 'namida', 憂: 'urei', 鬱: 'utsu', 怒: 'ikari', 痛: 'itami',
  苦: 'kurushimi', 怖: 'kowai', 恐: 'osore', 寂: 'sabishii', 孤: 'ko', 独: 'doku', 狂: 'kuru',
  温: 'nukumori', 暖: 'atataka', 冷: 'tsumeta', 寒: 'samu', 涼: 'suzu', 熱: 'atsu',

  // Nature, elements, cosmos
  空: 'sora', 天: 'ten', 雲: 'kumo', 虹: 'niji', 雨: 'ame', 雫: 'shizuku', 露: 'tsuyu',
  雪: 'yuki', 霜: 'shimo', 氷: 'koori', 霧: 'kiri', 霞: 'kasumi', 風: 'kaze', 嵐: 'arashi',
  雷: 'kaminari', 稲: 'ina', 妻: 'tsuma', 炎: 'honoo', 火: 'hi', 光: 'hikari', 影: 'kage',
  闇: 'yami', 陽: 'hi', 日: 'hi', 月: 'tsuki', 星: 'hoshi', 夜: 'yoru', 朝: 'asa',
  夕: 'yuu', 暮: 'kure', 明: 'ake', 宵: 'yoi', 暁: 'akatsuki', 昼: 'hiru', 晩: 'ban',
  海: 'umi', 波: 'nami', 潮: 'shio', 岸: 'kishi', 浜: 'hama', 川: 'kawa', 滝: 'taki',
  泉: 'izumi', 湖: 'mizuumi', 池: 'ike', 沼: 'numa', 深: 'fuka', 淵: 'fuchi', 山: 'yama',
  峰: 'mine', 谷: 'tani', 丘: 'oka', 原: 'hara', 野: 'no', 森: 'mori', 林: 'hayashi',
  樹: 'ki', 木: 'ki', 枝: 'eda', 葉: 'ha', 花: 'hana', 蕾: 'tsubomi', 実: 'mi',
  草: 'kusa', 苔: 'koke', 砂: 'suna', 石: 'ishi', 岩: 'iwa', 崖: 'gake', 土: 'tsuchi',
  地: 'chi', 宙: 'chuu', 界: 'kai', 世: 'yo', 道: 'michi', 路: 'ji',

  // Body & human
  手: 'te', 指: 'yubi', 掌: 'tenohira', 腕: 'ude', 足: 'ashi', 膝: 'hiza', 瞳: 'hitomi',
  目: 'me', 眉: 'mayu', 瞼: 'mabuta', 唇: 'kuchibiru', 口: 'kuchi', 歯: 'ha', 舌: 'shita',
  耳: 'mimi', 鼻: 'hana', 頬: 'hoo', 髪: 'kami', 首: 'kubi', 肩: 'kata', 背: 'se',
  腹: 'hara', 腰: 'koshi', 肌: 'hada', 骨: 'hone', 血: 'chi', 息: 'iki', 声: 'koe',
  姿: 'sugata', 顔: 'gao', 体: 'karada', 命: 'inochi', 身: 'mi',

  // People & relations
  人: 'hito', 君: 'kimi', 僕: 'boku', 私: 'watashi', 貴: 'anata', 俺: 'ore', 彼: 'kare',
  誰: 'dare', 友: 'tomo', 敵: 'teki', 味: 'kata', 方: 'kata', 母: 'haha', 父: 'chichi',
  子: 'ko', 娘: 'musume', 兄: 'ani', 弟: 'otouto', 姉: 'ane', 妹: 'imouto',
  神: 'kami', 仏: 'hotoke', 魔: 'ma', 鬼: 'oni', 獣: 'kemono', 鳥: 'tori',

  // Colors & attributes
  白: 'shiro', 黒: 'kuro', 赤: 'aka', 青: 'ao', 黄: 'ki', 緑: 'midori', 紫: 'murasaki',
  藍: 'ai', 茜: 'akane', 碧: 'heki', 翠: 'sui', 金: 'kin', 銀: 'gin', 銅: 'dou',
  色: 'iro', 浅: 'asa', 高: 'taka', 低: 'hiku', 広: 'hiro', 狭: 'sema',
  遠: 'too', 近: 'chika', 長: 'naga', 短: 'mijika', 重: 'omo', 軽: 'karu', 強: 'tsuyo',
  弱: 'yowa', 硬: 'kata', 柔: 'yawa', 早: 'haya', 速: 'haya', 遅: 'oso', 鋭: 'surudo',
  鈍: 'nibu', 美: 'utsukushii', 醜: 'minikui', 清: 'kiyo', 濁: 'nigo', 純: 'jun', 粋: 'iki',
  真: 'shin', 偽: 'nise', 嘘: 'uso', 幻: 'maboroshi', 儚: 'hakanai', 脆: 'moroi',

  // Objects & abstracts
  音: 'oto', 詞: 'kotoba', 琴: 'koto', 笛: 'fue',
  鐘: 'kane', 鈴: 'suzu', 弦: 'tsuru', 鏡: 'kagami', 扉: 'tobira', 窓: 'mado', 鍵: 'kagi',
  鎖: 'kusari', 輪: 'wa', 針: 'hari', 糸: 'ito', 紐: 'himo', 刃: 'yaiba', 剣: 'tsurugi',
  銃: 'juu', 弓: 'yumi', 矢: 'ya', 盾: 'tate', 鎧: 'yoroi', 冠: 'kanmuri', 羽: 'hane',
  翼: 'tsubasa', 舟: 'fune', 船: 'fune', 車: 'kuruma', 機: 'ki', 旗: 'hata', 灯: 'akari',
  燭: 'tou', 檻: 'ori', 籠: 'kago', 箱: 'hako', 杯: 'sakazuki', 瓶: 'bin',
  玉: 'tama', 珠: 'tama', 宝: 'takara', 晶: 'shou', 硝: 'garasu',
  書: 'sho', 本: 'hon', 紙: 'kami', 筆: 'fude', 墨: 'sumi', 印: 'shirushi', 標: 'shirube',
  線: 'sen', 点: 'ten', 円: 'en', 角: 'kado', 端: 'hashi', 底: 'soko',

  // Space & time
  時: 'toki', 分: 'fun', 秒: 'byou', 年: 'toshi', 刻: 'koku',
  瞬: 'shun', 間: 'aida', 期: 'ki', 節: 'setsu', 春: 'haru', 夏: 'natsu', 秋: 'aki',
  冬: 'fuyu', 昔: 'mukashi', 今: 'ima', 前: 'mae', 後: 'ato', 次: 'tsugi', 初: 'hatsu',
  上: 'ue', 下: 'shita', 中: 'naka', 外: 'soto', 内: 'uchi', 奥: 'oku',
  横: 'yoko', 縦: 'tate', 表: 'omote', 裏: 'ura', 東: 'higashi', 西: 'nishi', 南: 'minami', 北: 'kita',
  大: 'oo', 小: 'chii', 最: 'sai', 全: 'subete', 半: 'han', 新: 'atara', 古: 'furu',
  正: 'tada', 逆: 'gyaku', 同: 'onaji', 異: 'koto', 他: 'hoka', 毎: 'mai', 何: 'nani',

  // Numbers & counters
  零: 'rei', 一: 'ichi', 二: 'ni', 三: 'san', 四: 'yon', 五: 'go', 六: 'roku',
  七: 'nana', 八: 'hachi', 九: 'kyuu', 十: 'juu', 百: 'hyaku', 千: 'sen', 万: 'man', 億: 'oku',
};

// Sort vocabulary by character length descending so longer phrases match first
const SORTED_KANJI_VOCABULARY = [...KANJI_VOCABULARY].sort((a, b) => b[0].length - a[0].length);

/**
 * Checks if a string contains any Japanese characters (Hiragana, Katakana, Kanji, or Half-width Katakana).
 */
export function isJapanese(text: string): boolean {
  if (!text) return false;
  return /[\u3040-\u309F\u30A0-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uFF66-\uFF9F]/.test(text);
}

/**
 * Transliterates a segment of Kana (Hiragana and Katakana) into Romaji.
 * Handles sokuon (っ/ッ double consonant) and chōonpu (ー long vowel prolongation).
 */
function kanaToRomaji(kana: string): string {
  let result = '';
  let i = 0;

  while (i < kana.length) {
    const ch = kana[i];

    // Handle sokuon (small tsu っ or ッ)
    if (ch === 'っ' || ch === 'ッ') {
      i++;
      if (i >= kana.length) continue;

      // Look ahead to find next consonant
      const nextTwo = kana.slice(i, i + 2);
      const nextSub = HIRAGANA_DIGRAPHS[nextTwo] || KATAKANA_DIGRAPHS[nextTwo] ||
                      HIRAGANA_SINGLES[kana[i]] || KATAKANA_SINGLES[kana[i]];
      if (nextSub) {
        const leadConsonant = nextSub[0].toLowerCase();
        // For 'ch', geminate with 't' (e.g. matchi)
        if (nextSub.startsWith('ch')) {
          result += 't';
        } else if (/[a-z]/.test(leadConsonant)) {
          result += leadConsonant;
        }
      }
      continue;
    }

    // Handle chōonpu (ー prolonged sound mark)
    if (ch === 'ー') {
      const prevVowel = result.slice(-1).toLowerCase();
      if (['a', 'i', 'u', 'e', 'o'].includes(prevVowel)) {
        result += prevVowel;
      }
      i++;
      continue;
    }

    // Check digraphs (2 kana characters)
    const twoChars = kana.slice(i, i + 2);
    if (HIRAGANA_DIGRAPHS[twoChars]) {
      result += HIRAGANA_DIGRAPHS[twoChars];
      i += 2;
      continue;
    }
    if (KATAKANA_DIGRAPHS[twoChars]) {
      result += KATAKANA_DIGRAPHS[twoChars];
      i += 2;
      continue;
    }

    // Check single kana
    if (HIRAGANA_SINGLES[ch]) {
      result += HIRAGANA_SINGLES[ch];
      i++;
      continue;
    }
    if (KATAKANA_SINGLES[ch]) {
      result += KATAKANA_SINGLES[ch];
      i++;
      continue;
    }

    // Non-kana character
    result += ch;
    i++;
  }

  return result;
}

// In-memory memoization cache for ultra-fast, zero-overhead conversion
const ROMAJI_MEMO_CACHE = new Map<string, string>();
const MAX_CACHE_SIZE = 1000;

/**
 * Converts Japanese text containing Kanji, Hiragana, and Katakana into Latin Romaji.
 * Normalizes half-width Katakana and full-width ASCII via NFKC.
 * Leaves English, numbers, spaces, and Latin characters completely unaltered.
 */
export function toRomaji(text: string): string {
  if (!text || typeof text !== 'string') return '';
  const normalized = text.normalize('NFKC');
  if (!isJapanese(normalized)) return text;

  const cached = ROMAJI_MEMO_CACHE.get(normalized);
  if (cached !== undefined) return cached;

  let current = normalized;

  // 1. Replace Japanese punctuation with standard clean punctuation
  for (const [jpPunct, repl] of Object.entries(JP_PUNCTUATION)) {
    if (current.includes(jpPunct)) {
      current = current.split(jpPunct).join(repl);
    }
  }

  // 2. Greedily match and replace high-frequency Kanji compounds (longest matches first)
  for (const [kanji, romaji] of SORTED_KANJI_VOCABULARY) {
    if (current.includes(kanji)) {
      // Surround with space delimiters so converted words separate naturally
      current = current.split(kanji).join(` ${romaji} `);
    }
  }

  // Insert space between remaining kanji and standard particles to prevent bunched words like "sora noshitade"
  // e.g. 空の下で -> 空 の 下 で
  current = current.replace(/([\u4E00-\u9FFF])([のへとでもがをには])(?=[\u4E00-\u9FFF])/g, '$1 $2 ');
  current = current.replace(/([\u4E00-\u9FFF])(で|に|へ|を|は|が|と|も|から|まで|より)(?=[、。！？!?\s]|$)/g, '$1 $2 ');

  // 3. Fallback for any remaining isolated single kanji
  for (const [kanji, romaji] of Object.entries(SINGLE_KANJI_MAP)) {
    if (current.includes(kanji)) {
      current = current.split(kanji).join(romaji);
    }
  }

  // 4. Process remaining kana and characters token by token
  // Split into tokens of Kana vs non-Kana
  const tokens = current.split(/([\u3040-\u309F\u30A0-\u30FFー]+)/g);
  const convertedTokens = tokens.map((tok) => {
    if (/[\u3040-\u309F\u30A0-\u30FFー]/.test(tok)) {
      // Standalone particles
      if (tok === 'は') return ' wa ';
      if (tok === 'へ') return ' e ';
      if (tok === 'を') return ' o ';
      if (tok === 'の') return ' no ';
      if (tok === 'が') return ' ga ';
      if (tok === 'に') return ' ni ';
      if (tok === 'で') return ' de ';
      if (tok === 'と') return ' to ';
      if (tok === 'も') return ' mo ';
      if (tok === 'から') return ' kara ';
      if (tok === 'まで') return ' made ';
      return kanaToRomaji(tok);
    }
    return tok;
  });

  let assembled = convertedTokens.join('');

  // Guarantee NO unmapped Japanese Kanji glyphs remain in the final Romaji output
  assembled = assembled.replace(/[\u3400-\u4DBF\u4E00-\u9FFF]/g, '');

  // 5. Clean up spacing while preserving punctuation and quotes cleanly
  assembled = assembled
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.\-?!~•)\]"'])/g, '$1')
    .replace(/(["'(\[])\s+/g, '$1')
    .trim();

  // Cache result for rapid frame rendering
  if (ROMAJI_MEMO_CACHE.size >= MAX_CACHE_SIZE) {
    ROMAJI_MEMO_CACHE.clear();
  }
  ROMAJI_MEMO_CACHE.set(normalized, assembled);

  return assembled;
}

/**
 * Transliterates an individual LyricWord, preserving its exact start and end timestamps.
 */
export function transliterateLyricWord(word: LyricWord): LyricWord {
  const origText = word.originalText || word.text;
  let text = origText;
  if (text === 'は') text = 'wa';
  else if (text === 'へ') text = 'e';
  else if (text === 'を') text = 'o';
  else text = toRomaji(text);

  return {
    ...word,
    text,
    romajiText: text,
    originalText: origText,
  };
}

/**
 * Transliterates an array of LyricLines into readable Latin Romaji.
 * Guarantees exact preservation of start and end millisecond timestamps.
 */
export function transliterateLyricLines(lines: LyricLine[]): LyricLine[] {
  if (!lines || lines.length === 0) return [];

  return lines.map((line) => {
    const origText = line.originalText || line.text;
    const transliteratedText = toRomaji(origText);
    const transliteratedWords = line.words && line.words.length > 0
      ? line.words.map(transliterateLyricWord)
      : undefined;

    const romajiTokens = transliteratedText.split(/\s+/).filter(Boolean);
    let finalWords = transliteratedWords;
    if ((!finalWords || finalWords.length <= 1) && romajiTokens.length > 1) {
      const lineDuration = Math.max(romajiTokens.length * 60, line.endTimeMs - line.startTimeMs);
      const weights = romajiTokens.map((w) => Math.max(1, w.length));
      const totalWeight = weights.reduce((sum, w) => sum + w, 0);

      let weightAccum = 0;
      finalWords = romajiTokens.map((wText, idx) => {
        const wStart = line.startTimeMs + Math.round((lineDuration * weightAccum) / totalWeight);
        weightAccum += weights[idx];
        const wEnd = idx === romajiTokens.length - 1
          ? line.endTimeMs
          : line.startTimeMs + Math.round((lineDuration * weightAccum) / totalWeight);
        return {
          text: wText,
          romajiText: wText,
          originalText: origText,
          startTimeMs: wStart,
          endTimeMs: Math.max(wStart + 20, wEnd),
        };
      });
    }

    return {
      ...line,
      text: transliteratedText,
      romajiText: transliteratedText,
      originalText: origText,
      words: finalWords,
    };
  });
}
