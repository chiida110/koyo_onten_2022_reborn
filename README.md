# 甲陽掲示板 (2022 音展) reborn

2022年の音展で公開した匿名掲示板を、現在の Node.js / MariaDB で動くように復元したもの。

- `back/` … [onten_2022_back](https://github.com/chiida110/onten_2022_back) (master) — WebSocket サーバー・静的ファイル配信
- `front/` … [onten_2022_front](https://github.com/chiida110/onten_2022_front) (master) — 画面 (素の HTML/CSS/JS)

## 必要なもの

- Node.js 22 以上 (26 LTS で動作確認)
- MariaDB または MySQL (MariaDB 13.1 で動作確認)

## セットアップ

1. DB を作る

   ```sh
   mariadb -u root -p < back/schema.sql
   ```

   `chat` DB に `user_state` / `room_list` / スレッド#0 (`room_0`) が作られる。

2. リポジトリ直下に `secrets/` を作る (git 管理外)

   | ファイル | 中身 |
   |---|---|
   | `fullchain.pem` / `privkey.pem` | TLS 証明書と秘密鍵 |
   | `db_container_name.txt` | DB のホスト (例: `127.0.0.1`) |
   | `db_username.txt` / `db_password.txt` | DB のユーザー・パスワード |
   | `mail_user.txt` / `mail_clientId.txt` / `mail_clientSecret.txt` / `mail_refreshToken.txt` | 通報メール用 Gmail OAuth2 情報 (ローカルで試すだけならダミーで可) |

   ローカル用の自己署名証明書は次で作れる:

   ```sh
   openssl req -x509 -newkey rsa:2048 -nodes -keyout secrets/privkey.pem -out secrets/fullchain.pem -days 365 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
   ```

3. 起動

   ```sh
   cd back
   npm install
   npm run https   # 静的配信 https://<host>:1137/  (front/ を配信)
   npm run wss     # WebSocket wss://<host>:1138
   ```

4. ブラウザで `https://<host>:1137/wss.html` を開く。
   自己署名証明書の場合は先に `https://<host>:1138` も開いて警告を許可しておくこと (しないと WebSocket が繋がらない)。

## 管理用コマンド (`back/` で実行)

```sh
npm run id -- 1.2.3.4                     # IP → 当日のユーザーID
npm run ip -- <user_id_long> 20221101     # 内部ID + 日付 → IP
npm run punish -- ban 1.2.3.4 2022-12-31T00:00:00 理由   # ban / mute
npm run utf -- decode16 121,93,0,32       # DB の数値列 ⇔ 文字列
```

## 注意

- `wss.html` の Google Analytics タグ (UA-) は 2023 年にサービス終了しており計測されない。害はないので元のまま残している。
- `front/fonts/ipagp-mona-woff2.woff2` は IPAモナーフォント 1.0.8 の `ipagp-mona.ttf` を woff2 に変換したもの。ライセンスは `front/fonts/README_ipamona.txt` と `COPYING.font.ja.txt` を参照。元にあったサブセット版 (`ipagp-mona-subset-woff2.woff2`) は残っていないため 404 になるが、CSS の2番目の指定 (フル版) が使われるので表示は同じ。
- `front/svg/logo.svg` / `favicon.svg` は元の `.gitignore` で除外されていたため、当時のデータ (2022音展関係.zip の favicon.svg、ロゴと同じ図柄) から復元した。

## 元コードからの変更点

見た目とコードは極力そのまま。変えたのは以下だけ。

**動かすための変更**
- `back/package.json` を追加 (元は .gitignore で除外されていた)。ws 8 / mysql2 3 / nodemailer 10
- ユーザーID生成の暗号を RC2 (`rc2-64-cbc`、今の Node では標準で使えない) から AES (`aes-128-cbc`) に変更。鍵が日付から決まる仕組みはそのまま。そのため当時の DB に残っている内部ID (`user_id_long`) は `get_user_ip.js` では復号できない
- 証明書パスを実行ディレクトリ基準から `__dirname` 基準に
- `https.js` の配信先を `../2chan_html` → `../front` に、`bjcodes.net` 固定のリダイレクト・リンクを相対パスに
- フロントの接続先を `wss://bjcodes.net:1138` → `wss://<開いているホスト>:1138` に、Cookie の `Domain=bjcodes.net` を削除 (どのドメインでも動くように)
- `back/schema.sql` を追加 (当時のテーブル構成を復元)

**バグ修正**
- スレッド作成時のテーブル定義: 最近の MariaDB/MySQL では `time timestamp` が NULL になり投稿日時が 1970 年になる → `default current_timestamp` を明示。`user_ip` を IPv6 が入る `varchar(45)` に
- IP が7文字以下 (`::1`, `1.2.3.4` など) だとユーザーIDに `undefined` が混ざり、strict モードの DB では投稿できない → AES への変更で暗号が常に32桁以上になり解消
- `get_user_id.js` をコマンドとして実行すると初期化前の変数を参照して落ちる
- SQL インジェクション: クライアントから来た値を SQL に直接埋め込んでいた → 整数チェックとプレースホルダ化
- 不正な JSON・存在しないスレッドへの `button_update`・DB 接続失敗で、サーバープロセスごと落ちる
- スレッド ID を `count(*)-1` で決めていて、同時作成でずれる → `insertId` を使用
- 保存型 XSS: WebSocket に直接 `<script>` 等を送ると他人の画面で実行できた → 表示時に生の `<>"'\`` を無害化 (通常の投稿の見た目は変わらない)
- 接続チェックの条件が逆で無応答を検出できていなかった / 古い接続の close で新しい接続まで切れる reload ループ
- スレッド作成制限の更新時に `muted_until` を書き換えていた
- `ping` の `break` 抜け、`http.js` のリダイレクト後の二重応答
- エラー内容をサーバーのログに出すように (クライアントには従来どおり送らない)
