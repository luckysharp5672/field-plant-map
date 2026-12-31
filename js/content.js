// ============================================================
// 見た目と言葉（仕組みのコードに直書きしないためにここへ集める）
//   植物の中身は data/plants.json、ゾーンは data/zones.json
// ============================================================
window.CONTENT = {
  TITLE: 'フィールド植物マップ',
  SUB: 'モリジェネ フィールドワーク',
  ICONS: ['🌿', '🍃', '🌱', '🍄', '🦋', '🐞', '🌸', '🍂', '🌲', '🪻'],
  // 合言葉の絵（順番も合言葉のうち。並びは変えない：番号で保存している）
  PASS: ['🐶', '🐱', '🐰', '🐻', '🐸', '🐟', '🐦', '🍎', '🍓', '⭐', '🌙', '🚗'],
  // 観察の状態 → 表示
  STATE: {
    confirmed: { label: '確定', color: '#1B7A4B', icon: '✅' },
    ai: { label: 'AI判定', color: '#2A7A6C', icon: '🤖' },
    review: { label: '要確認', color: '#D98A1F', icon: '❓' },
    free: { label: '名前入力', color: '#1E5081', icon: '✏️' },
    unknown: { label: '未同定', color: '#8A9391', icon: '？' },
    none: { label: '未同定', color: '#8A9391', icon: '？' },
    error: { label: '判定待ち', color: '#8A9391', icon: '⏳' }
  },
  HABITAT: { forest: '林内', edge: '林縁・道端', grass: '草地・田畑', stream: '沢沿い・水辺', plantation: '植林地', town: '人家まわり' },
  MONTH_HINT: '位置と季節から、この場所で見られそうな植物を先に絞っています。'
};
