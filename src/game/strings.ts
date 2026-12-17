/**
 * CRATE WAVE 2 strings in English and simplified Chinese.
 *
 * Flat keys:
 *   skin.<id>.name
 *   crate.<id>.name
 *   crate.<id>.desc
 *
 * The UI renders English by default; every key exists in both locales so a
 * language switch and the test suite can read the same table.
 */

export type Locale = 'en' | 'zh';

const EN_SKIN_NAMES: Readonly<Record<string, string>> = {
  'ship-starhopper': 'STARHOPPER',
  'ship-red-comet': 'RED COMET',
  'ship-lunar-scout': 'LUNAR SCOUT',
  'ship-astro-blaze': 'ASTRO BLAZE',
  'ship-nebula-wing': 'NEBULA WING',
  'ship-quasar-jet': 'QUASAR JET',
  'ship-galaxy-cruiser': 'GALAXY CRUISER',
  'ship-nova-titan': 'NOVA TITAN',
  'ship-solar-phoenix': 'SOLAR PHOENIX',
  'ship-void-star': 'VOID STAR',

  'animal-tabby-cat': 'TABBY CAT',
  'animal-happy-pup': 'HAPPY PUP',
  'animal-golden-chick': 'GOLDEN CHICK',
  'animal-red-panda': 'RED PANDA',
  'animal-snow-bunny': 'SNOW BUNNY',
  'animal-king-lion': 'KING LION',
  'animal-polar-bear': 'POLAR BEAR',
  'animal-fire-fox': 'FIRE FOX',
  'animal-rainbow-unicorn': 'RAINBOW UNI',
  'animal-aurora-whale': 'AURORA WHALE',

  'alien-slime-buddy': 'SLIME BUDDY',
  'alien-martian-mite': 'MARTIAN MITE',
  'alien-glorp': 'GLORP',
  'alien-zorg': 'ZORG',
  'alien-space-squid': 'SPACE SQUID',
  'alien-cyber-mantis': 'CYBER MANTIS',
  'alien-crystal-grey': 'CRYSTAL GREY',
  'alien-galaxy-brain': 'GALAXY BRAIN',
  'alien-overlord-zrg': 'OVERLORD ZRG',
  'alien-xeno-queen': 'XENO QUEEN',

  'car-mini-coupe': 'MINI COUPE',
  'car-beach-buggy': 'BEACH BUGGY',
  'car-taxi-cab': 'TAXI CAB',
  'car-rally-racer': 'RALLY RACER',
  'car-hot-rod': 'HOT ROD',
  'car-neon-drift': 'NEON DRIFT',
  'car-monster-truck': 'MONSTER TRUCK',
  'car-golden-gt': 'GOLDEN GT',
  'car-turbo-titan': 'TURBO TITAN',
  'car-phantom-racer': 'PHANTOM RACER',

  'xmas-snowman': 'SNOWMAN',
  'xmas-gingerbread': 'GINGERBREAD',
  'xmas-elf': 'ELF',
  'xmas-reindeer': 'REINDEER',
  'xmas-toy-soldier': 'TOY SOLDIER',
  'xmas-snow-queen': 'SNOW QUEEN',
  'xmas-yeti': 'YETI',
  'xmas-frost-king': 'FROST KING',
  'xmas-rudolph': 'RUDOLPH',
  'xmas-santa': 'SANTA',

  'sport_kick': 'Kick Kid',
  'sport_hoop': 'Hoopster',
  'sport_ace': 'Ace Bat',
  'sport_rally': 'Racket Kid',
  'sport_boxer': 'Boxer',
  'sport_blade': 'Ice Blade',
  'sport_drift': 'Drift Racer',
  'sport_wave': 'Wave Rider',
  'sport_general': 'Field General',
  'sport_champ': 'Golden Champ',

  'food_burger': 'Burger',
  'food_donut': 'Donut',
  'food_sushi': 'Sushi',
  'food_pizza': 'Pizza',
  'food_taco': 'Taco',
  'food_icecream': 'Ice Cream',
  'food_watermelon': 'Watermelon',
  'food_hotdog': 'Hot Dog',
  'food_candy': 'Candy',
  'food_goldchef': 'Golden Chef',

  'music_cassette': 'Tape Pal',
  'music_drum': 'Drum Bud',
  'music_disc': 'Disc Spin',
  'music_phones': 'Sound Cans',
  'music_box': 'Boombox',
  'music_mic': 'Mic Drop',
  'music_guitar': 'Guitar Kid',
  'music_sax': 'Sax Star',
  'music_ball': 'Disco Ball',
  'music_gold': 'Golden Mic',

  'fantasy_slime': 'Moss Slime',
  'fantasy_elf': 'Star Elf',
  'fantasy_pixie': 'Dew Pixie',
  'fantasy_knight': 'Iron Knight',
  'fantasy_wizard': 'Rune Wizard',
  'fantasy_unicorn': 'Moon Unicorn',
  'fantasy_castle': 'Sky Keep',
  'fantasy_wyrm': 'Ember Wyrm',
  'fantasy_phoenix': 'Sun Phoenix',
  'fantasy_fairyqueen': 'Fairy Queen',

  'robot_tin': 'Tin Pal',
  'robot_toast': 'Toast Bot',
  'robot_vac': 'Vac Bot',
  'robot_clock': 'Clockwork',
  'robot_drone': 'Hover Drone',
  'robot_sat': 'Orbit Bot',
  'robot_droid': 'Droid Kid',
  'robot_mech': 'Mech Pilot',
  'robot_titan': 'Giant Bot',
  'robot_core': 'Omega Core',

  'ocean_bubbleray': 'Bubble Ray',
  'ocean_coralcrab': 'Coral Crab',
  'ocean_tidepony': 'Tide Pony',
  'ocean_reefturtle': 'Reef Turtle',
  'ocean_lanternfish': 'Lantern Fish',
  'ocean_coralguardian': 'Coral Guardian',
  'ocean_pearlbloom': 'Pearl Bloom',
  'ocean_stormeel': 'Storm Eel',
  'ocean_icebergtitan': 'Iceberg Titan',
  'ocean_kraken': 'Giant Kraken',

  'dino_hatchling': 'Egg Hatchling',
  'dino_leafstego': 'Leaf Stego',
  'dino_trihorn': 'Trihorn Tot',
  'dino_swiftclaw': 'Swift Claw',
  'dino_skypterry': 'Sky Pterry',
  'dino_mossback': 'Mossback',
  'dino_magmashell': 'Magma Shell',
  'dino_sailspino': 'Sail Spino',
  'dino_prismhorn': 'Prism Horn',
  'dino_trexking': 'T-Rex King',
};

const ZH_SKIN_NAMES: Readonly<Record<string, string>> = {
  'ship-starhopper': '星跃火箭',
  'ship-red-comet': '红色彗星',
  'ship-lunar-scout': '月球侦察机',
  'ship-astro-blaze': '烈焰宇航',
  'ship-nebula-wing': '星云之翼',
  'ship-quasar-jet': '类星喷气机',
  'ship-galaxy-cruiser': '银河巡洋舰',
  'ship-nova-titan': '新星泰坦',
  'ship-solar-phoenix': '太阳凤凰',
  'ship-void-star': '虚空之星',

  'animal-tabby-cat': '虎斑猫',
  'animal-happy-pup': '快乐小狗',
  'animal-golden-chick': '黄金小鸡',
  'animal-red-panda': '小熊猫',
  'animal-snow-bunny': '雪兔',
  'animal-king-lion': '狮王',
  'animal-polar-bear': '北极熊',
  'animal-fire-fox': '火焰狐',
  'animal-rainbow-unicorn': '彩虹独角兽',
  'animal-aurora-whale': '极光鲸',

  'alien-slime-buddy': '史莱姆伙伴',
  'alien-martian-mite': '火星小虫',
  'alien-glorp': '格洛普',
  'alien-zorg': '佐格',
  'alien-space-squid': '太空鱿鱼',
  'alien-cyber-mantis': '赛博螳螂',
  'alien-crystal-grey': '水晶灰人',
  'alien-galaxy-brain': '银河大脑',
  'alien-overlord-zrg': '兹格霸主',
  'alien-xeno-queen': '异形女王',

  'car-mini-coupe': '迷你轿跑',
  'car-beach-buggy': '沙滩越野车',
  'car-taxi-cab': '出租车的士',
  'car-rally-racer': '拉力赛车',
  'car-hot-rod': '热棒车',
  'car-neon-drift': '霓虹漂移',
  'car-monster-truck': '怪兽卡车',
  'car-golden-gt': '黄金GT',
  'car-turbo-titan': '涡轮泰坦',
  'car-phantom-racer': '幽灵赛车',

  'xmas-snowman': '雪人',
  'xmas-gingerbread': '姜饼人',
  'xmas-elf': '精灵',
  'xmas-reindeer': '驯鹿',
  'xmas-toy-soldier': '玩具士兵',
  'xmas-snow-queen': '冰雪女王',
  'xmas-yeti': '雪怪',
  'xmas-frost-king': '冰霜国王',
  'xmas-rudolph': '鲁道夫',
  'xmas-santa': '圣诞老人',

  'sport_kick': '小踢球',
  'sport_hoop': '篮球仔',
  'sport_ace': '棒球手',
  'sport_rally': '网球拍',
  'sport_boxer': '拳击手',
  'sport_blade': '冰刀手',
  'sport_drift': '赛车手',
  'sport_wave': '冲浪手',
  'sport_general': '四分卫',
  'sport_champ': '金牌冠军',

  'food_burger': '汉堡',
  'food_donut': '甜甜圈',
  'food_sushi': '寿司',
  'food_pizza': '披萨',
  'food_taco': '塔可',
  'food_icecream': '冰淇淋',
  'food_watermelon': '西瓜',
  'food_hotdog': '热狗',
  'food_candy': '糖果',
  'food_goldchef': '黄金主厨',

  'music_cassette': '磁带仔',
  'music_drum': '小鼓',
  'music_disc': '唱片仔',
  'music_phones': '耳机仔',
  'music_box': '录音机',
  'music_mic': '麦克风',
  'music_guitar': '吉他手',
  'music_sax': '萨克斯',
  'music_ball': '镜面球',
  'music_gold': '金牌麦克风',

  'fantasy_slime': '苔藓史莱姆',
  'fantasy_elf': '星光精灵',
  'fantasy_pixie': '露珠小仙',
  'fantasy_knight': '铁甲骑士',
  'fantasy_wizard': '符文法师',
  'fantasy_unicorn': '月光独角兽',
  'fantasy_castle': '天空城堡',
  'fantasy_wyrm': '余烬飞龙',
  'fantasy_phoenix': '烈焰凤凰',
  'fantasy_fairyqueen': '精灵女王',

  'robot_tin': '铁皮仔',
  'robot_toast': '烤面包机',
  'robot_vac': '吸尘仔',
  'robot_clock': '发条仔',
  'robot_drone': '悬浮机',
  'robot_sat': '卫星机',
  'robot_droid': '人形机',
  'robot_mech': '机甲手',
  'robot_titan': '巨型机',
  'robot_core': '终极核心',

  'ocean_bubbleray': '泡泡鳐鱼',
  'ocean_coralcrab': '珊瑚螃蟹',
  'ocean_tidepony': '潮汐海马',
  'ocean_reefturtle': '礁石海龟',
  'ocean_lanternfish': '提灯鱼',
  'ocean_coralguardian': '珊瑚守卫',
  'ocean_pearlbloom': '珍珠巨蚌',
  'ocean_stormeel': '雷电海鳗',
  'ocean_icebergtitan': '冰山巨人',
  'ocean_kraken': '巨型海妖',

  'dino_hatchling': '破壳小恐龙',
  'dino_leafstego': '树叶剑龙',
  'dino_trihorn': '三角龙宝宝',
  'dino_swiftclaw': '迅捷迅猛龙',
  'dino_skypterry': '天空翼龙',
  'dino_mossback': '苔藓巨龙',
  'dino_magmashell': '熔岩甲龙',
  'dino_sailspino': '帆背棘龙',
  'dino_prismhorn': '水晶角龙',
  'dino_trexking': '霸王龙国王',
};

const EN_CRATE_NAMES: Readonly<Record<string, string>> = {
  spaceship: 'SPACESHIP',
  animal: 'ANIMAL',
  alien: 'ALIEN',
  car: 'CAR',
  christmas: 'CHRISTMAS',
  sports: 'SPORTS',
  food: 'FOOD',
  music: 'MUSIC',
  fantasy: 'FANTASY',
  robot: 'ROBOT',
  ocean: 'OCEAN',
  dinosaur: 'DINOSAUR',
};

const ZH_CRATE_NAMES: Readonly<Record<string, string>> = {
  spaceship: '太空宝箱',
  animal: '动物宝箱',
  alien: '外星宝箱',
  car: '赛车宝箱',
  christmas: '圣诞宝箱',
  sports: '运动',
  food: '美食宝箱',
  music: '音乐',
  fantasy: '奇幻宝箱',
  robot: '机器人',
  ocean: '海洋宝箱',
  dinosaur: '恐龙宝箱',
};

const EN_CRATE_DESCS: Readonly<Record<string, string>> = {
  spaceship: 'Rockets, saucers and star cruisers',
  animal: 'Pets, wild cats and a space whale',
  alien: 'Slimes, squids and alien royalty',
  car: 'Coupes, monster trucks and a ghost racer',
  christmas: 'Snow, gifts and a secret Santa',
  sports: 'Ten athletes drawn in code. Calm, fast, bright.',
  food: 'Ten food friends drawn in code, with one golden chef hidden inside.',
  music: 'Ten music makers drawn in code. Soft beat, bright sound.',
  fantasy: 'Ten storybook characters drawn in code, with one fairy queen hidden inside.',
  robot: 'Ten robots drawn in code. Quiet gears, bright eyes.',
  ocean: 'Sea friends. One secret.',
  dinosaur: 'Dino friends. One king.',
};

const ZH_CRATE_DESCS: Readonly<Record<string, string>> = {
  spaceship: '火箭、飞碟和星际巡洋舰，画出你的太空伙伴。',
  animal: '宠物、野猫，还有一头太空鲸。',
  alien: '史莱姆、鱿鱼和异星皇室。',
  car: '轿跑、怪兽卡车和一位幽灵赛车手。',
  christmas: '雪花、礼物，藏着一位圣诞老人。',
  sports: '十个运动角色，平静、轻快、明亮。',
  food: '十个用代码画出的美食伙伴，里面藏着一位黄金主厨。',
  music: '十个音乐角色，柔和节拍，明亮音色。',
  fantasy: '十个用代码画出的童话角色，其中藏着一位精灵女王。',
  robot: '十个机器人，安静齿轮，明亮眼睛。',
  ocean: '海洋朋友，藏着一个秘密。',
  dinosaur: '恐龙朋友，藏着一位国王。',
};

function buildLocale(skinNames: Readonly<Record<string, string>>, crateNames: Readonly<Record<string, string>>, crateDescs: Readonly<Record<string, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, name] of Object.entries(skinNames)) out[`skin.${id}.name`] = name;
  for (const [id, name] of Object.entries(crateNames)) out[`crate.${id}.name`] = name;
  for (const [id, desc] of Object.entries(crateDescs)) out[`crate.${id}.desc`] = desc;
  return out;
}

const EN_LOOT_STRINGS: Readonly<Record<string, string>> = {
  'loot.nearMiss': 'So close!',
};

const ZH_LOOT_STRINGS: Readonly<Record<string, string>> = {
  'loot.nearMiss': '就差一点！',
};

const EN_REVIVE_STRINGS: Readonly<Record<string, string>> = {
  'revive.title': 'REVIVE',
  'revive.cost': '250 SPARKS to continue',
  'revive.short': 'Not enough SPARKS',
  'revive.reviving': 'Reviving...',
  'revive.cancel': 'CANCEL',
};

const ZH_REVIVE_STRINGS: Readonly<Record<string, string>> = {
  'revive.title': '复活',
  'revive.cost': '继续需要 250 SPARKS',
  'revive.short': 'SPARKS 不足',
  'revive.reviving': '正在复活...',
  'revive.cancel': '取消',
};

/**
 * PASS D "What's new" card copy. Every patch note lives in this one block so
 * the crate and skin counts can be updated in one edit.
 */
export interface NewsLocaleCopy {
  readonly title: string;
  readonly ok: string;
  readonly a11y: string;
  readonly headlines: readonly string[];
  readonly body: readonly string[];
  readonly closing: string;
}

export const NEWS_COPY: Readonly<Record<Locale, NewsLocaleCopy>> = Object.freeze({
  en: Object.freeze({
    title: "What's new",
    ok: 'Got it',
    a11y: 'Close update card',
    headlines: Object.freeze([
      '40 new levels L61-L100',
      '10 new crates. 30 crates, 300 skins',
      'Daily quests: 50 SPARKS/day',
      'Collection and weekly board',
      'Calm Play: steadier feedback',
    ]),
    body: Object.freeze([
      '40 new levels, L61 to L100. Gaps are steadier and fairer.',
      'New bosses: LOCK CORE, ECHO CORE, BOUNCE CORE.',
      'Boss levels: L45, L60, L75.',
      '10 new crates: 30 crates, 300 skins. Older skins replaced.',
      'Daily quests: 2 runs, 60 dodges, 1 clear. 50 SPARKS.',
      'Collection screen: filter crates, see locked skins.',
      'Weekly board: one best run a week. Starts Monday UTC+8.',
      'Duplicate skins refund 5 to 50 SPARKS. New achievements.',
      'Calm Play and Reduce Motion: fewer effects.',
    ]),
    closing: 'Play at your own pace.',
  }),
  zh: Object.freeze({
    title: '更新内容',
    ok: '知道了',
    a11y: '关闭更新提示',
    headlines: Object.freeze([
      '新增40关',
      '新宝箱与新皮肤',
      '每日任务：50火花',
      '图鉴与每周排行榜',
      '平静模式：反馈更稳',
    ]),
    body: Object.freeze([
      '新增40个关卡，L61到L100。缺口更公平。',
      '新首领：锁定核心、回声核心、弹跳核心',
      '首领关卡：L45、L60、L75',
      '10个新宝箱，共30个、300款皮肤，旧皮肤替换',
      '每日任务：2局、60躲避、1通关，得50火花',
      '图鉴：按宝箱筛选，查看未解锁皮肤',
      '每周榜：周一 UTC+8 开始，每周一次最佳',
      '重复皮肤返还 5–50 火花。新增成就徽章。',
      '平静模式与减弱动态效果：减少特效，反馈更稳',
    ]),
    closing: '按自己的节奏玩。',
  }),
});

const EN_NEWS_STRINGS: Readonly<Record<string, string>> = {
  'news.title': NEWS_COPY.en.title,
  'news.ok': NEWS_COPY.en.ok,
  'news.a11y': NEWS_COPY.en.a11y,
};

const ZH_NEWS_STRINGS: Readonly<Record<string, string>> = {
  'news.title': NEWS_COPY.zh.title,
  'news.ok': NEWS_COPY.zh.ok,
  'news.a11y': NEWS_COPY.zh.a11y,
};

export const STRINGS: Readonly<Record<Locale, Readonly<Record<string, string>>>> = Object.freeze({
  en: Object.freeze({ ...buildLocale(EN_SKIN_NAMES, EN_CRATE_NAMES, EN_CRATE_DESCS), ...EN_LOOT_STRINGS, ...EN_REVIVE_STRINGS, ...EN_NEWS_STRINGS }),
  zh: Object.freeze({ ...buildLocale(ZH_SKIN_NAMES, ZH_CRATE_NAMES, ZH_CRATE_DESCS), ...ZH_LOOT_STRINGS, ...ZH_REVIVE_STRINGS, ...ZH_NEWS_STRINGS }),
});

export const SKIN_IDS_WITH_STRINGS: readonly string[] = Object.keys(EN_SKIN_NAMES);

export function t(key: string, locale: Locale = 'en'): string {
  return STRINGS[locale]?.[key] ?? STRINGS.en[key] ?? key;
}
