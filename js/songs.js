// ===== 歌曲清單（單人模式）=====
// 歌曲來自 music/ 資料夾的 mp3。每首歌的譜面（charts/N.json）是用音訊分析（偵測鼓點與音高）預先產生的，格式：
//   {"bpm":120,"duration":180.5,"notes":[{"time":1.5,"lane":0}, ...]}   time=秒，lane=0~3
// 想改歌名：修改下面的 title。想新增歌曲：把 mp3 放進 music/，新增一筆（chart 填 null 時，會依 bpm 自動產生簡單譜面）：
//   { id:'song-7', title:'歌名', bpm:128, audio:'music/7.mp3', chart:null, offset:0 }
//   offset＝音檔第一拍出現的秒數（歌曲開頭有空白時才需要調整）
export const SONGS = [
  { id:'song-1', title:'音樂 1', artist:'', bpm:154, duration:246.28, audio:'music/1.mp3', chart:'charts/1.json' },
  { id:'song-2', title:'音樂 2', artist:'', bpm:88, duration:184.37, audio:'music/2.mp3', chart:'charts/2.json' },
  { id:'song-3', title:'音樂 3', artist:'', bpm:96, duration:197.17, audio:'music/3.mp3', chart:'charts/3.json' },
  { id:'song-4', title:'音樂 4', artist:'', bpm:123, duration:181.86, audio:'music/4.mp3', chart:'charts/4.json' },
  { id:'song-5', title:'音樂 5', artist:'', bpm:126, duration:223.06, audio:'music/5.mp3', chart:'charts/5.json' },
  { id:'song-6', title:'音樂 6', artist:'', bpm:88, duration:274.42, audio:'music/6.mp3', chart:'charts/6.json' }
];


// 依 BPM 自動產生譜面（固定種子，同一首歌每次譜面相同）
export function autoChart(bpm, duration, offset=0){
  const beat = 60/bpm, notes = []; let seed = Math.round(bpm*1000) % 2147483646 + 1;
  const rnd = () => (seed = seed*16807 % 2147483647) / 2147483647;
  for(let b=4; offset + b*beat < duration; b++){
    notes.push({time:+(offset + b*beat).toFixed(3), lane:Math.floor(rnd()*4)});
    if(rnd() < .45 && offset + (b+.5)*beat < duration) notes.push({time:+(offset + (b+.5)*beat).toFixed(3), lane:Math.floor(rnd()*4)});
  }
  return notes;
}
export const DIFFS = [   // 難度＝音符從頂端落到判定線所需秒數（越短越快）
  {lv:1, name:'入門', ap:2.4}, {lv:2, name:'簡單', ap:1.9}, {lv:3, name:'普通', ap:1.5}, {lv:4, name:'困難', ap:1.2}, {lv:5, name:'極限', ap:.95}
];
