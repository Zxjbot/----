// ===== Supabase 連線設定 =====
// 只能填「專案網址」和「公開金鑰（Publishable key，或舊版的 anon public key）」。
// ⚠ 絕對不要填 secret / service_role 金鑰（那是管理員金鑰，放進網頁會讓所有人都能改你的資料）。
// 兩個都留空 = 不啟用雲端，網站像以前一樣把資料存在各自的瀏覽器裡。
export const SUPABASE_URL = 'https://zlikckojsmyoiylrqpmi.supabase.co';        // 例如：'https://abcdefghijk.supabase.co'
export const SUPABASE_ANON_KEY = 'sb_publishable_d581WAHnDte-Q5T-7bS_6w_E5UiZ8cL';   // 例如：'sb_publishable_xxxxxxxx' 或 'eyJhbGciOi...'
