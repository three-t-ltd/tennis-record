// ============================================================
//  config.js ― Firebase 設定（Googleログイン / クラウド同期用）
// ------------------------------------------------------------
//  ▼ここに自分の Firebase プロジェクトの設定を貼るだけ！
//     手順は README.md を参照。
//  ▼未設定のままでも「ローカルモード」で全機能そのまま使えます
//     （この端末のブラウザに保存 / ログイン不要）。
// ============================================================

export const firebaseConfig = {
  apiKey: "AIzaSyDXhG81VWF2Nt6S9MAPfXOj0zM43P862A0",
  authDomain: "tennis-record-6c16f.firebaseapp.com",
  projectId: "tennis-record-6c16f",
  storageBucket: "tennis-record-6c16f.firebasestorage.app",
  messagingSenderId: "883509971941",
  appId: "1:883509971941:web:b89ae1ee69163c997dbd0c",
};

// apiKey と projectId が入っていれば Firebase 有効と判定。
// ただし URL に ?local=1 を付けた場合はローカルモードで開く（動作確認・オフラインデモ用）。
const forceLocal = typeof location !== 'undefined' && /[?&]local=1\b/.test(location.search);
export const firebaseEnabled = !!(firebaseConfig.apiKey && firebaseConfig.projectId) && !forceLocal;
