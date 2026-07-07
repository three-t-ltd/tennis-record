# 🎾 Tennis Record ― 硬式テニス試合記録アプリ

お子さんの公式戦を **1ポイントずつライブ記録** し、勝敗・ゲーム・タイブレークを自動計算、
試合ごとの **スタッツ（獲得ポイント率・ブレーク・サーブ成功率・ウィナー/エラー等）** を残せる
iPhone対応のWebアプリ（PWA）です。Googleログインでクラウド同期もできます。

---

## ✨ 特長

- **本格スコアリングエンジン** … デュース/アド、ノーアド、タイブレーク、マッチタイブレーク、サーブ交代まで自動計算
- **対応形式（6方式）**
  - **6ゲーム先取**：先に6ゲーム到達で勝ち（2ゲーム差不要・6-5で終了）。タイブレーク無し
  - **4ゲーム先取**：同方式で4ゲーム。タイブレーク無し
  - **8ゲームプロセット**：7-7→9-7まで（2ゲーム差）。8-8で7ptタイブレーク
  - **1セットマッチ**：5-5→7-5まで。6-6で7ptタイブレーク
  - **3セットマッチ**：1セットマッチをどちらかが2セット先取するまで
  - **ショートセット**：4ゲームの3セットマッチ。3-3で7ptタイブレーク
  - ＋オプションで **ノーアド**・**ファイナル10ptマッチTB** を切替可
- **2つの入力モード** … クイック（タップのみ）と詳細（サーブ1st/2nd・決まり方・ネットプレー）
- **セット別＋トータルのサマリー**（ページ送り）… 項目は Aces / Double Faults / 1st Serve IN % / 1st Serve PTS WON % / 2nd Serve PTS WON % / Winners / Unforced Errors / Net Points Won / Break Points Won / Total Points Won（`83(19/23)` 形式表示）
- **ブレークポイントは自動判定**、ネットポイントは詳細入力で記録
- **メモ＆写真** … 試合ごとに所感メモと写真を保存（写真は自動で軽量化）
- **棄権 / 記録中止**（ライブ画面右上の「⋯」）
  - **棄権**：どちらが棄権したか選ぶ → 相手の勝ちで確定（スコアは棄権時点＋「RET」表記・戦績に計上）
  - **記録中止**：「途中経過を保存（勝敗なし・戦績に不計上）」か「破棄（削除）」を選択
- **選手プロフィール** … お子さん複数人の戦績（勝率）を管理
- **PWA** … iPhoneのホーム画面に追加してアプリのように起動、オフラインでも記録可
- **保存先2モード** … ①ローカル保存（設定不要ですぐ使える） ②Googleログイン＋クラウド同期（複数端末で共有）

---

## 🚀 まずは使ってみる（設定不要）

ローカルサーバーで開くだけで、すべての機能が **ローカル保存モード** で動きます。

```powershell
cd tennis-app
python -m http.server 5178
```

ブラウザで <http://localhost:5178> を開く → 選手を登録 → 「新しい試合」で記録開始。

> ※ ローカル保存モードのデータは、その端末・そのブラウザの中だけに保存されます。
> ※ Firebase設定済みでも、URLの末尾に **`?local=1`** を付けて開くと一時的にローカルモード（ログイン不要）で動作確認できます。

---

## ☁️ Googleログイン＋クラウド同期を有効にする（任意）

複数端末で共有したい／データを安全に残したい場合は、無料のFirebaseを使います。

### 1. Firebaseプロジェクトを作成
1. <https://console.firebase.google.com> にアクセスし「プロジェクトを追加」
2. 好きな名前（例：`tennis-record`）で作成（GoogleアナリティクスはオフでOK）

### 2. ウェブアプリを登録して設定値を取得
1. プロジェクト概要の **`</>`（ウェブ）** アイコンをクリック
2. アプリのニックネームを入力して登録
3. 表示される `firebaseConfig` の値をコピー

### 3. `js/config.js` に貼り付け
`tennis-app/js/config.js` を開き、コピーした値を入れます。

```js
export const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "tennis-record.firebaseapp.com",
  projectId: "tennis-record",
  storageBucket: "tennis-record.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef",
};
```

### 4. Googleログインを有効化
Firebaseコンソール → **Authentication** → 「始める」 → **Sign-in method** →
**Google** を有効にして保存。

### 5. Firestore（データベース）を作成
Firebaseコンソール → **Firestore Database** → 「データベースを作成」→
本番モードで作成。作成後、**ルール** タブを開いて以下に置き換えて公開：

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```
（＝ログインした本人のデータだけ読み書きできる、という安全設定）

### 6. 公開ドメインを許可
Authentication → **Settings** → **承認済みドメイン** に、
アプリを公開するドメイン（例：`your-name.github.io`）を追加。
`localhost` は最初から入っています。

これで `js/config.js` に値が入っていれば自動的にクラウドモードになり、
ヘッダーに「Googleでログイン」ボタンが出ます。

---

## 📱 iPhoneのホーム画面に追加する（PWA）

1. iPhoneのSafariで公開URLを開く
2. 共有ボタン（□に↑）→ **「ホーム画面に追加」**
3. アイコンから全画面アプリとして起動できます

---

## 🌐 公開する（どちらか）

### A. Firebase Hosting（Googleログインと相性◎）
```powershell
npm install -g firebase-tools
firebase login
cd tennis-app
firebase init hosting   # public フォルダは「.」（カレント）を指定
firebase deploy
```

### B. GitHub Pages
`tennis-app` の中身をリポジトリのルート（または `/docs`）に置き、
Settings → Pages で公開。※Googleログインを使う場合は手順6でそのドメインを承認済みに追加。

---

## 🗂 ファイル構成

```
tennis-app/
├─ index.html            アプリ本体（画面の枠）
├─ manifest.webmanifest  PWA設定
├─ sw.js                 Service Worker（オフライン対応）
├─ css/styles.css        デザイン
├─ icons/                アプリアイコン
└─ js/
   ├─ scoring.js  ★スコア計算エンジン（純粋ロジック・テスト済み）
   ├─ stats.js     試合スタッツ算出
   ├─ store.js     保存層（Firebase / ローカル 両対応）
   ├─ config.js    ▶ Firebase設定はここに貼る
   └─ app.js       画面・操作・ライブスコアリング
```

## 💾 データ設計のポイント
各試合は「サーブ先攻」と「得点者の並び（1ポイントごと）」だけを保存し、
表示・スコア・統計はすべてそこから再計算します。
そのため **ワンタップUndo** や **後からの統計追加** が容易で、データも軽量です。

---
Made with 🎾 for がんばるジュニア選手
