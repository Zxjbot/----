// 語言資料：以「繁體中文原文」為鍵。簡體由字元對照表自動轉換，英文由下方字典／規則翻譯。
const PAIRS = '並并個个偵侦側侧創创區区單单啟启囉啰圍围擊击擇择擬拟擴扩數数斷断於于時时暢畅會会條条樂乐標标樹树機机檔档歡欢歸归準准滾滚滿满漸渐瀏浏無无煙烟為为現现畫画療疗發发碼码競竞節节紀纪級级結结綠绿維维綻绽線线練练縮缩繞绕習习聖圣聲声與与舊旧葉叶著着衝冲裝装視视覺觉覽览觸触記记設设許许評评誕诞誤误說说請请讀读變变讓让貝贝軌轨較较輪轮輸输轉转連连進进遊游過过選选邊边鈕钮鋸锯鋼钢錄录錯错鍵键長长閉闭開开間间關关階阶隨随雙双離离電电頁页順顺題题額额願愿顯显飛飞點点齒齿內内動动卻却對对導导將将專专層层應应彈弹後后從从戰战戲戏掛挂換换淺浅減减測测溫温環环疊叠癒愈確确種种紋纹腦脑藍蓝處处寫写慣惯張张針针捲卷則则脈脉團团塊块幹干暱昵稱称檸柠桿杆濺溅燈灯積积腳脚語语調调體体風风頭头統统幫帮儲储編编輯辑資资難难載载極极簡简預预徑径敗败該该認认計计門门獨独來来別别續续遲迟達达齊齐夾夹緩缓熱热輕轻經经搖摇暫暂產产盤盘還还沒没組组裡里繼继這这';
export const S2 = {}; for(let i=0;i<PAIRS.length;i+=2) S2[PAIRS[i]] = PAIRS[i+1];
export const toHans = s => s.replace(/[\u3400-\u9fff]/g, c => S2[c] || c);

export const EN = {
 '音樂互動站':'Music Interaction Hub','主畫面':'Home','4K 節奏':'4K Rhythm','粒子共創':'Particle Jam','聖誕樹':'Xmas Tree',
 '// 跨裝置音樂互動空間 //':'// Cross-device music playground //',
 '4K 節奏':'4K rhythm game','選歌和難度，單人挑戰':'Pick a song and a difficulty, play solo','音遊 · 四人對戰':'Rhythm · 4-Player Versus','房間代碼 最多 4 人競技':'Room code · up to 4 players',
 '粒子共創':'Particle jam','按任意鍵或點螢幕，和其他人一起演奏':'Press keys or tap the screen to play with others','聖誕樹':'Christmas tree','寫下願望，掛到樹上':'Write a wish and hang it on the tree',
 '背景音樂':'Background Music','星河夜空':'Starry Galaxy','氛圍 · 柔和長音':'Ambient · soft pads','霓虹脈衝':'Neon Pulse','Synthwave · 電子節拍':'Synthwave · electronic beats',
 '雪夜鋼琴':'Snowy Night Piano','療癒 · 鋼琴琶音':'Soothing · piano arpeggios','未播放，點選上方曲目即可開始':'Not playing. Pick a track above to start.','音量':'Volume',
 '畫面款式':'Visual Style','款式一：紫色漸變':'Style 1: Purple gradient','款式二：粉色漸變淺藍':'Style 2: Pink to light blue','款式三：綠金唯美':'Style 3: Lime and aqua',
 '點擊空白處可放煙火':'Click empty space for fireworks','送出':'Send','使用說明':'Help','關閉':'Close','收合或展開選單':'Collapse or expand menu','字體與語言設定':'Font & language settings',
 '字體與語言':'Font & Language','字體大小':'Font size','寫下你的願望…（最多 50 字）':'Write your wish… (max 50 chars)','暱稱（選填）':'Nickname (optional)','樹上已經掛滿了':'The tree is full',
 '目前所在的頁面說明會自動標示並捲動到位。按':'The section for the page you are on is highlighted automatically. Press','、點背景或 ✕ 都能關閉。':', click the backdrop or ✕ to close.',
 '左側選單：':'Left menu: ','四個入口按鈕（音遊單人、音遊四人對戰、粒子共創、聖誕樹），點一下即可進入；按選單右邊的 ‹ › 可收合／展開。':'Four entry buttons (Solo, 4-Player Versus, Particle Jam, Wish Tree) — click to enter; use ‹ › beside the menu to collapse or expand it.',
 '背景音樂：':'Background music: ','三首無限循環的背景音樂（Soft、Rock、Jingle Bells），點選開始播放，再點一次停止；離開主畫面會自動停止。可用音量滑桿調整大小聲。播放時畫面最後方會出現一排隨旋律跳動的小方格粒子。':'Three endlessly looping tracks (Soft, Rock, Jingle Bells). Click one to play, click again to stop; leaving Home stops it automatically. Use the volume slider to adjust loudness. While playing, a row of small square particles at the very back jumps with the melody.',
 '畫面款式：':'Visual style: ','紫色漸變、粉色漸變淺藍、綠金唯美三種（款式三為青檸與冰塊的清透風格），選擇後會自動記住。':'Purple gradient, pink-to-light-blue, and lime & aqua (style 3 is a clear lime-and-ice look). Your choice is remembered.',
 '煙火：':'Fireworks: ','點擊畫面空白處（或按任意鍵）會綻放小方格煙火，煙火會慢慢散去，但不會發出聲音。':'Click empty space (or press any key) to launch square-pixel fireworks that fade slowly — silently.',
 '字體與語言：':'Font & language: ','點右上角「Aa」可切換繁體中文／简体中文／English，並用滑桿調整字體大小，設定會自動記住。':'Click "Aa" at the top right to switch between 繁體中文 / 简体中文 / English and adjust the font size with the slider. Settings are remembered.',
 '上方導覽列可隨時切換模式；右上角「？」開啟本說明。第一次需點擊畫面後瀏覽器才允許播放聲音。':'Use the top bar to switch modes any time; the "?" at the top right opens this help. Browsers only allow sound after your first click.',
 '4K 節奏遊戲（單人／四人對戰）':'4K Rhythm Game (Solo / 4-Player)','玩法：':'How to play: ','音符從上方落下，到底部白色判定線時按下對應軌道。':'Notes fall from the top; press the matching lane when they reach the white judgment line at the bottom.',
 '電腦：':'Computer: ','對應由左到右四條軌道。':' = the four lanes from left to right.','手機：':'Mobile: ','點擊畫面下半部的四個軌道感應區，支援多指同時按。':'Tap the four lane zones in the lower half of the screen; multi-touch is supported.',
 '判定：':'Judgement: ','誤差 ±50ms 內':'Within ±50ms is ','（1000 分）、±120ms 內':' (1000 pts), within ±120ms is ','（600 分）、錯過為':' (600 pts), a miss is ','並中斷 Combo。連擊越高，每次命中額外加分越多（上限 100 連擊）。':' and breaks your Combo. Higher combos add more bonus points per hit (capped at 100).',
 '單人模式：':'Solo: ','選一首歌開始，結束後顯示評級（S／A／B／C／D）、分數、最大連擊與準確率。':'Pick a song to start; afterwards you get a grade (S/A/B/C/D), score, max combo and accuracy.',
 '四人對戰：':'4-Player: ','輸入 6 碼房間代碼與好友同房，最多 4 人比分數（連線功能於第二階段啟用，目前可先單機練習）。':'Enter a 6-character room code to join friends (up to 4 players, compare scores). Online play arrives in phase 2; for now you can practice offline.',
 '檔案與排行榜：':'Profile & leaderboard: ','遊玩次數、各曲最高分與歌曲排行榜會自動記錄；結算後可「再玩一次」或「返回選曲」。':'Play count, best scores and per-song leaderboards are saved automatically; after the results you can "Play again" or "Back to songs".',
 '粒子共創（80 人共創）':'Interactive Music Particles (80-player jam)','白鍵':'White keys ','，黑鍵':', black keys ','，也可直接用滑鼠點琴鍵。':', or just click the keys with your mouse.',
 '聖誕樹':'Christmas tree','許願：':'Wish: ','在下方輸入框寫下願望（':'Write your wish in the box below (','最多 50 字':'max 50 characters','）並可填暱稱（最多 12 字，不填則顯示「匿名」），按「送出」，便條會沿隨機曲線飛上樹，掛在不重疊的位置。':'), optionally add a nickname (up to 12 characters; blank shows "Anonymous"), then press "Send"; the note flies up the tree on a random curve and hangs at a non-overlapping spot.',
 '冷卻：':'Cooldown: ','每次送出後需等待':'After each send you must wait ','90 秒':'90 s','，按鈕會顯示倒數秒數，重新整理頁面也不會歸零。':'; the button shows the countdown and refreshing the page will not reset it.',
 '旋轉：':'Rotate: ','在畫面上按住左右拖曳（手機用手指滑動），可繞著聖誕樹旋轉，放開後會有慣性。':'Press and drag left/right (swipe on mobile) to spin around the tree; it keeps some momentum after release.',
 '放大：':'Zoom: ','滑鼠滾輪在游標位置局部放大／縮小（最高 3.2 倍），':'Use the mouse wheel to zoom in/out at the cursor (up to 3.2×); ','雙擊畫面':'double-click','可重設。':' to reset.',
 '讀願望：':'Read wishes: ','點擊樹上面向你的任一張便條，會彈出卡片顯示內容與暱稱；點卡片或空白處關閉。背面的便條請先旋轉樹再點。':'Click any note facing you to open a card with its text and nickname; click the card or empty space to close it. Rotate the tree first to reach notes on the back.','雪地互動：':'Snow interaction: ','點擊雪地會留下腳印與雪粉；點樹或快速轉動樹會抖落積雪，雪團落地會濺起雪花、留下凹痕並讓樹下積雪變厚；彩燈也會在雪地上映出光影。樹幹與樹根是立體的，旋轉時樹皮紋路會跟著轉。':'Click the snow to leave footprints and a puff of powder; click the tree or spin it fast to shake snow off — clumps splash on landing, leave dents and thicken the drift under the tree; the lights also glow on the snow. The trunk and roots are 3D, so the bark pattern turns as you rotate.',
 '畫面會自動偵測效能，較舊的裝置會減少針葉數量以維持流暢。':'The page monitors performance and reduces the needle count on older devices to stay smooth.',
 // 節奏遊戲選單與結算
 '房間代碼':'Room code','建立／加入房間':'Create / Join room','輸入 6 碼代碼與好友同房（最多 4 人）。連線於第二階段啟用，目前可先單機練習。':'Enter a 6-character code to join friends (up to 4). Online play arrives in phase 2; you can practice offline for now.',
 '房間對戰將於第二階段（Socket.io）啟用':'Room versus will be enabled in phase 2 (Socket.io)','排行榜':'Leaderboard','分數':'Score','再玩一次':'Play again','返回選曲':'Back to songs',
 '建立你的資料':'Set up your profile','編輯個人資料':'Edit profile','選一張頭像，再輸入暱稱，也可以按「隨機頭像」讓系統抽一張。':'Pick an avatar and enter a nickname, or press "Random avatar" to let the system pick one.','隨機頭像':'Random avatar','暱稱':'Nickname','輸入暱稱（最多 9 字）':'Enter a nickname (max 9 chars)','請輸入暱稱（最多 9 字）':'Please enter a nickname (max 9 characters)','開始':'Start','儲存':'Save','頭像':'Avatar',
 '個人資料：':'Profile: ','第一次進站會請你選擇頭像（可按「隨機頭像」由系統抽一張）並輸入暱稱（最多 9 字）；設定後頭像會顯示在右上角，點它可以重新編輯。':'On your first visit you pick an avatar (press "Random avatar" to let the system draw one) and enter a nickname (up to 9 characters). Your avatar then appears at the top right — click it to edit.',
 '4K 節奏':'4K rhythm game','單人模式':'Solo Mode','歌曲':'Songs','難度（落下速度）':'Difficulty (fall speed)','開始':'Start','積分榜':'Leaderboard','尚無紀錄':'No records yet','最高分':'Top score',
 '先在左側選歌和難度，再按「開始」':'Pick a song and a difficulty on the left, then press "Start"','載入中…':'Loading…','載入失敗，請確認音檔路徑':'Failed to load — check the audio path','新紀錄':'New record','返回選單':'Back to menu','✕ 結束':'✕ Quit',
 '入門':'Beginner','簡單':'Easy','普通':'Normal','困難':'Hard','極限':'Extreme','按':'Press ',
 '4K 節奏遊戲':'4K Rhythm Game','選曲：':'Songs: ','左側可歌曲（目前為內建預設曲，之後可加入你的音檔）。':'Choose a song on the left (songs come from the music/ folder).','難度：':'Difficulty: ','左側可選 1～5 級，等級越高，音符落下的速度越快（1 最簡單、5 最難）。':'Choose level 1–5 on the left; the higher the level, the faster the notes fall (1 easiest, 5 hardest).',
 '排行榜：':'Leaderboard: ','每首歌都有自己的排行榜，最高分玩家的名稱與分數會顯示在畫面上方與歌曲下方；同一位玩家只保留最高分。所有玩家共用同一份排行榜（需要連上雲端）。':'Every song has its own leaderboard; the top player’s name and score are shown at the top of the screen and under the song. Only each player’s best score is kept, and all players share the same leaderboard (cloud connection required).',
 '離開：':'Leave: ','遊玩中按':'While playing, press ','或右上角「✕ 結束」可中途離開（不計分）。結束後會顯示評級（S／A／B／C／D）、分數、最大連擊與準確率。':' or "✕ Quit" at the top right to leave mid-song (no score). When finished you get a grade (S/A/B/C/D), score, max combo and accuracy.',
 '音遊：':'Rhythm game: ','點選「4K 節奏」會開啟獨立頁面 rhythm.html；在左側選歌曲與難度（1 最簡單、5 最難）。操作說明請在該頁按右上角「？」。':'"Rhythm · Solo" opens the separate rhythm.html page; pick a song and difficulty on the left (1 easiest, 5 hardest). Press "?" at the top right of that page for controls.',
 '三個入口按鈕（音遊單人、粒子共創、聖誕樹），點一下即可進入；按選單右邊的 ‹ › 可收合／展開。':'Three entry buttons (Solo Rhythm, Particle Jam, Wish Tree) — click to enter; use ‹ › beside the menu to collapse or expand it.',
 '音樂':'Music','音效':'SFX','延遲校正':'Latency calibration','聲音比畫面慢（例如藍牙耳機）請往 + 調，聲音比畫面快請往 − 調。':'If the sound lags behind the picture (e.g. Bluetooth headphones) move the slider toward +; if the sound is ahead, toward −.',
 '長按音符：':'Hold notes: ','長條音符要在到達判定線時按下並':'Long notes must be pressed as they reach the judgment line and ','一直按住':'held down','，到尾端再放開；提早放開會算 Miss。按住期間會持續加分。':', then released at the end; releasing early counts as a Miss. You keep scoring while holding.',
 '音量與校正：':'Volume & calibration: ','左側（遊玩中按左上角的「音量」）可分別調整音樂與音效音量；若覺得音符與聲音對不上（例如使用藍牙耳機），請用「延遲校正」微調。':'Adjust music and SFX volume separately on the left (press "Volume" at the top left while playing); if notes and sound feel out of sync (e.g. Bluetooth headphones), fine-tune with "Latency calibration".',
 '特效與音效：':'Effects & sounds: ','每次敲擊都有光環與火花，Perfect／Good／Miss 的音效各不相同，四條軌道的音高也略有不同。左側的「音效風格」可切換不同的敲擊音色（小鼓＋撥弦、小鼓＋啵、清脆、厚實、悶響），並用「厚度」調整低頻的重量。':'Every hit has a ring and sparks; Perfect and Good have their own sounds and each lane is pitched slightly differently. Use "Hit sound style" on the left to switch between crisp, heavy and soft, and "Weight" to set how strong the low end is.',
 '左側可歌曲（來自 music 資料夾，音符已與歌曲節拍對齊）。':'Choose a song on the left (from the music folder; notes are aligned to the song’s beat).',
 '輕柔舒緩':'Gentle and soothing','搖滾':'Rock','聖誕經典':'Christmas classics','背景音樂':'Background music','暫停音樂':'Pause music','播放音樂':'Play music',
'進入聖誕樹會自動播放循環的聖誕音樂；左上角的「音量」按鈕可調整音量或暫停。':'Entering the Christmas tree plays a looping Christmas track automatically; use the Volume button at the top left to change the volume or pause.',
 '敲擊鍵盤上的任何鍵就會發出聲音：不同的鍵對應不同音高，下排較低、上排較高；空白鍵會彈出和弦（鼓則是一組節奏）。也可以直接用滑鼠點擊畫面。':'Press any key on the keyboard to make a sound: different keys have different pitches (lower rows are lower, upper rows are higher) and the space bar plays a chord (a drum pattern on drums). You can also click the screen with the mouse.',
 '直接觸碰畫面任何位置即可發聲，支援多指；越靠左音越低、越靠右越高，越靠下力道越重，手指滑過畫面還能連續彈奏。':'Touch anywhere on the screen to play — multi-touch is supported. Further right = higher pitch, further down = harder, and sliding a finger across the screen plays continuously.',
 '視覺：':'Visuals: ','每次敲擊，中央的粒子球都會從落點產生波動並變色；短時間內連續敲擊越多次，波動越大、球體越亮。其他玩家的演奏會以較淡的波紋呈現。左上角顯示目前在線人數（現在為模擬）。':'Every hit sends a wave rippling across the central particle sphere from the point you hit and changes its color; the more you hit within a short time, the bigger the waves and the brighter the sphere. Other players appear as fainter ripples. The top-left shows players online (simulated for now).',
 '按任意鍵或點擊畫面即可演奏':'Press any key or click the screen to play',
 '單人':'Solo','多人':'Multiplayer','鋼琴':'Piano','吉他':'Guitar','小提琴':'Violin','鼓':'Drums',
 '單人模式：只有你聽得到':'Solo mode: only you can hear it','連線中…':'Connecting…','多人模式：已連線':'Multiplayer: connected',
 '多人模式：連不上伺服器，目前是模擬玩家（請先執行 node server.js）':'Multiplayer: cannot reach the server, showing simulated players (run node server.js first)',
 '房間已滿（80/80），已改為單人模式':'The room is full (80/80) — switched to solo mode','連線中斷，已改用模擬玩家':'Connection lost — using simulated players',
 '模式與樂器：':'Mode & instrument: ','右上角可選擇「單人」或「多人」模式，以及鋼琴、吉他、小提琴、鼓四種樂器。多人模式最多 80 人同時連線，大家的演奏（含各自選的樂器）會同步出現在每個人的畫面與聲音裡；需要用 node server.js 啟動伺服器，沒有伺服器時會改用模擬玩家。':'Choose "Solo" or "Multiplayer" and one of four instruments — piano, guitar, violin or drums — at the top right. Multiplayer connects up to 80 players at once; everyone’s playing (with their own instrument) shows up and is heard on every screen. It needs the server started with node server.js; without it, simulated players are used.',
 '這個暱稱已被使用，請換一個':'That nickname is already taken — please choose another','這個暱稱已被別人使用，請換一個暱稱後再繼續':'That nickname is taken by someone else — please pick another to continue',
 '排行榜同步中…':'Syncing leaderboard…',
 '還在冷卻中，請稍候':'Still cooling down — please wait','請先設定暱稱與頭像':'Please set up your nickname and avatar first','送出失敗，請稍後再試':'Failed to send — please try again later',
 '共用的樹：':'Shared tree: ','所有玩家看到的是同一棵樹：別人新增的便條會飛上你的樹，最多 100 張，滿了之後最舊的會慢慢淡出（需要連上雲端）。':'All players see the same tree: notes added by others fly onto your tree, up to 100 at a time; when it is full the oldest note slowly fades away (cloud connection required).',
 '字體':'Text','說明':'Help',
 '小鼓＋撥弦':'Snare + pluck','小鼓＋啵':'Snare + pop','音效風格':'Hit sound style','清脆':'Crisp','厚實':'Heavy','悶響':'Soft thud','厚度':'Weight','試聽音效':'Preview sounds',
 '星河夜空':'Starry Galaxy','霓虹脈衝':'Neon Pulse','雪夜鋼琴':'Snowy Night Piano'
};
const tEn = x => EN[x] !== undefined ? EN[x] : x;
export const PAT = [
 [/^個人檔案：遊玩 (\d+) 次$/, m => `Profile: ${m[1]} plays`],
 [/^(\d+) BPM · 最高 (\d+)$/, m => `${m[1]} BPM · Best ${m[2]}`],
 [/^：尚無紀錄$/, () => ': no records yet'],
 [/^：([\d /]+)$/, m => `: ${m[1]}`],
 [/^(.+) 結算$/, m => `${m[1]} — Results`],
 [/^最大連擊 (\d+)　準確率 ([\d.]+)%$/, m => `Max combo ${m[1]}  Accuracy ${m[2]}%`],
 [/^在線 (\d+)\/80（模擬）$/, m => `Online ${m[1]}/80 (simulated)`],
 [/^(\d+) 秒$/, m => `${m[1]} s`],
 [/^在線 (\d+)\/80$/, m => `Online ${m[1]}/80`],
 [/^Lv(\d) (.+)，落下時間 ([\d.]+) 秒$/, m => `Lv${m[1]} ${tEn(m[2])}, fall time ${m[3]} s`],
 [/^排行榜第 (\d+) 名$/, m => `Leaderboard rank #${m[1]}`],
 [/^♪ 播放中：(.+)（再點一次停止）$/, m => `♪ Playing: ${tEn(m[1])} (click again to stop)`]
];
export function toEn(src){
  const k = src.trim(); if(!k) return src;
  const lead = src.slice(0, src.length - src.trimStart().length), trail = src.slice(src.trimEnd().length);
  let o = EN[k]; if(o === undefined){ for(const [re,fn] of PAT){ const m = k.match(re); if(m){ o = fn(m); break; } } }
  return o === undefined ? src : lead + o + trail;
}
