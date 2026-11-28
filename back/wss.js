const fs = require("fs");
const path = require("path");
const https = require("https");
const mysql = require("mysql2");
const mysqlp = require("./mysqlPromise.js");
const websocket = require("ws");
const crypto = require("./crypto_kai.js");
const get_user_id = require("./get_user_id.js");
const get_user_ip = require("./get_user_ip.js");
const report = require("./report.js");

const options = {
  cert: fs.readFileSync(path.resolve(__dirname,"../secrets/fullchain.pem")),
  key: fs.readFileSync(path.resolve(__dirname,"../secrets/privkey.pem"))
};

const pool = mysql.createPool({
  connectionLimit: 20, //拡張してもいい
  host : fs.readFileSync(path.resolve(__dirname,"../secrets/db_container_name.txt")).toString().replace(/\r?\n/g, ''),
  user : fs.readFileSync(path.resolve(__dirname,"../secrets/db_username.txt")).toString().replace(/\r?\n/g, ''),
  password: fs.readFileSync(path.resolve(__dirname,"../secrets/db_password.txt")).toString().replace(/\r?\n/g, ''),
  port : 3306,
  database: "chat"
});

const server = https.createServer(options);
const wss = new websocket.Server({ server });

let user_cnt = 0; //同時接続者数

wss.on("connection", (ws,req)=>{
  user_cnt++;
  log("AUTOLOG", `Someone has joined. users ${user_cnt-1}->${user_cnt}`);

  let user_ip = ws._socket.remoteAddress.replace("::ffff:",""); //IPアドレス設定
  ws.user_ip = user_ip;
  ws.cur_room = 0;

  ws.banned_until = 0; //UTC (協定世界時) での 1970 年 1 月 1 日 0 時 0 分 0 秒
  ws.muted_until = 0;
  ws.restricted_until = 0;
  ws.ban_reason = "";
  ws.mute_reason = "";
  ws.registered = false;

  //接続確認(余分な接続を持っていたら廃棄)
  // let checkTimer = undefined, pingTimer = undefined;
  // function checkConnection(){
  //   if(checkTimer != undefined) return;
  //
  //   checkTimer = setTimeout(() => {
  //     ws.send(JSON.stringify({
  //       type:"pong"
  //     }));
  //     if(pingTimer != undefined){
  //       pingTimer = setTimeout(() => {
  //         pingTimer = undefined;
  //         console.log("pong killed");
  //         ws.close();
  //       }, 3000);
  //     }
  //     checkTimer = undefined;
  //   }, 30000);
  // }
  // checkConnection();

  ws.on("message", async (json)=>{
      const now = Date.now(); //現在時刻(ミリ)
      user_ip = ws._socket.remoteAddress.replace("::ffff:",""); //IPアドレス更新
      ws.user_ip = user_ip;

      //ban・mute・restricted判定(毎回)
      await mysqlp.queryp(pool,`select * from user_state where user_ip=?`,false,[user_ip])
      .then(async (user)=>{
        if(user == undefined){ //初接続
          if(ws.registered) return;
          else ws.registered = true;
          await mysqlp.queryp(pool,`insert into user_state (user_ip) values(?)`,false,[user_ip]);
        } else { //情報取得
          ws.registered = true;
          ws.banned_until = new Date(user.banned_until).getTime();
          ws.muted_until = new Date(user.muted_until).getTime();
          ws.restricted_until = new Date(user.restricted_until).getTime();
          ws.ban_reason = user.ban_reason;
          ws.mute_reason = user.mute_reason;
        }
      }).catch(err => {
        send_err(ws,"エラーが発生しました",err);
      });

      if(ws.banned_until > now){ //BANの場合
        ws.send(JSON.stringify({
          type: "banned",
          until: ws.banned_until,
          reason: ws.ban_reason
        }));
        return
      } else {
        //muteの場合
        ws.send(JSON.stringify({
          type: "muted",
          until: ws.muted_until,
          reason: ws.mute_reason
        }));
        //スレッド作成制限の場合
        ws.send(JSON.stringify({
          type: "restricted",
          until: ws.restricted_until
        }));
      }

      //ここからリクエスト処理
      let got_data;
      try {
        got_data = JSON.parse(json);
      } catch {
        got_data = undefined;
      }
      if(!is_valid_request(got_data)){ //不正なリクエスト(SQLインジェクション対策)
        send_err(ws,"不正なリクエストです");
        return;
      }

      switch(got_data.type){

        case "message":{ //to everyone
          if(ws.muted_until > now) return;

          //ID再生成(日付越え対策)
          const {user_id_long, user_id} = get_user_id(user_ip);

          const send_data = {
            type: "message",
            state: 0
          };

          const send_data_to_all = {
            type: "new_message",
            room_id: got_data.room_id
          };

          send_data.message = "投稿しています...";
          ws.send(JSON.stringify(send_data));
          //DBに保存
          //成功した場合 全員に送信
          mysqlp.queryp(pool,`insert into room_${got_data.room_id} (content,user_ip,user_id) values(?,?,?)`,false,[got_data.content,user_ip,user_id])
          .then(()=>{
            return mysqlp.queryp(pool,`select max(id), count(id) from room_${got_data.room_id}`)
          }).then((res)=>{
            send_data.state = 1;
            send_data.message = "投稿しました";
            send_data_to_all.comment_id = res["max(id)"];
            return mysqlp.queryp(pool,`update room_list set comments=${res["count(id)"]} where id=${got_data.room_id}`);
          }).then(()=>{
            ws.send(JSON.stringify(send_data));
            wss.clients.forEach((ws)=>{
              if(ws.user_ip == user_ip) send_data_to_all.mine = true;
              else send_data_to_all.mine = false;
              if(ws.cur_room == got_data.room_id) ws.send(JSON.stringify(send_data_to_all)); //同じスレッドにいるなら送信
            });
          }).catch(err => {
            send_err(ws,"投稿に失敗しました",err);
          });
          break;
        }

        case "get_comment":{ //to individual
          const {room_id, from, to} = got_data;
          const send_data = { type: "get_comment", state: 0};
          send_data.message = "コメントを読み込んでいます...";
          ws.send(JSON.stringify(send_data));
          let query;
          if(to != undefined) query = mysqlp.queryp(pool,`select * from room_${room_id} where id>=${from} and id<=${to}`,true);
          else query = mysqlp.queryp(pool,`select * from room_${room_id} where id>=${from}`,true);
          query.then((res)=>{
            send_data.state = 1;
            send_data.room_id = room_id;
            send_data.content = res;
            ws.cur_room = room_id;
            send_data.message = "コメントを読み込みました";
            return mysqlp.queryp(pool,`select name from room_list where id=${room_id}`);
          }).then((res)=>{
            send_data.room_name = res.name;
            ws.send(JSON.stringify(send_data));
          }).catch(err => {
            send_err(ws,"コメント読み込みに失敗しました",err);
          });
          break;
        }

        case "get_room_list":{
          const send_data = { type: "get_room_list", state: 0};
          send_data.message = "スレッドを読み込んでいます...";
          ws.send(JSON.stringify(send_data));
          const {from, to} = got_data;
          let query;
          if(to != undefined) query = mysqlp.queryp(pool,`select id, name, comments, last_comment from room_list where id>=${from} and id<=${to}`,true);
          else query = mysqlp.queryp(pool,`select id, name, comments, last_comment from room_list where id>=${from}`,true);
          query.then((res)=>{
            send_data.state = 1;
            send_data.content = res;
            send_data.message = "スレッドを読み込みました";
            ws.send(JSON.stringify(send_data));
          }).catch(err => {
            send_err(ws,"スレッド読み込みに失敗しました",err);
          });
          break;
        }

        case "create_room":{
          if(ws.restricted_until > now) return;
          ws.restricted_until = now + 43200000;
          ws.send(JSON.stringify({
            type: "restricted",
            until: ws.restricted_until
          }));

          const send_data = { type: "create_room", state: 0};
          const send_data_to_all = {type: "new_room"};

          send_data.message = "スレッドを作成しています...";
          ws.send(JSON.stringify(send_data));
          mysqlp.queryp(pool,`insert into room_list (name, created_by) values(?, ?)`,false,[got_data.name, user_ip])
          .then((res)=>{
            const room_id = res.insertId; //count(*)-1だと同時作成時にずれるため
            send_data.room_id = room_id;
            send_data_to_all.room_id = room_id;
            return mysqlp.queryp(pool,`create table room_${room_id} (id int auto_increment primary key, content varchar(2048), user_ip varchar(45), user_id varchar(8), time timestamp not null default current_timestamp)`)
          }).then(()=>{
            return mysqlp.queryp(pool,`update user_state set restricted_until=? where user_ip=?`,false,[get_date_string_for_db(new Date(ws.restricted_until)), user_ip])
          }).then(()=>{
            send_data.state = 1;
            send_data.message = "スレッドの作成に成功しました";
            send_data_to_all.message = "新しいスレッドが作成されました";
            ws.send(JSON.stringify(send_data));

            wss.clients.forEach((client)=>{
              if(client != ws) client.send(JSON.stringify(send_data_to_all)); //別人なら送信
            });
          }).catch(err => {
            send_err(ws,"スレッドの作成に失敗しました",err);
          });
          break;
        }

        case "button_update":{
          const send_data = {type: "button_update"};
          mysqlp.queryp(pool,`select max(id) from room_${got_data.room_id}`)
          .then((res)=>{
            send_data.max = res["max(id)"];
            ws.send(JSON.stringify(send_data));
          }).catch(err => {
            send_err(ws,"エラーが発生しました",err);
          });
          break;
        }

        case "ban_check":{
          break;
        }

        case "report":{
          const send_data = { type: "report", state: 0};
          send_data.message = "送信しています...";
          ws.send(JSON.stringify(send_data));
          try {
            send_data.state = 1;
            send_data.message = "送信しました";
            const content = `From:${user_ip}\nID:${get_user_id(user_ip).user_id}\nTIME:${get_date_string()}\n${got_data.content}`;
            report(content);
          } catch {
            send_data.message = "送信に失敗しました";
          }
          ws.send(JSON.stringify(send_data));
          break;
        }

        case "ping":{
          ws.send(JSON.stringify({ type: "ping"}));
          break;
        }

        // case "pong":{
        //   console.log("pong");
        //   if (pingTimer) {
        //     clearTimeout(pingTimer);
        //     pingTimer = undefined;
        //   }
        //   checkConnection();
        //   break;
        // }
      }
  });

  ws.on("close", ()=>{
    user_cnt--;
    log("AUTOLOG", `Someone has left. users ${user_cnt+1}->${user_cnt}`);
  });

});

function log(kind="",message=""){ // input: (見出し, 本文)
  const num = kind.length+2;
  let hashtag = "";
  for(let i=0; i<num; i++) hashtag += "#";
  console.log(hashtag);
  console.log("#"+kind+"# "+get_date_string()+" "+message);
  console.log(hashtag);
}

function is_valid_request(got_data){ //input: (受信データ) output: (SQLに埋め込む値が安全ならtrue)
  if(typeof got_data !== "object" || got_data === null) return false;
  //スレッドID・コメントIDは整数のみ
  for(const key of ["room_id","from","to"]){
    if(got_data[key] !== undefined && got_data[key] !== null && !Number.isInteger(got_data[key])) return false;
  }
  //投稿内容・スレッド名はUTF-16の数値列("48,198,...")のみ
  const is_encoded = (str) => typeof str === "string" && /^[0-9,]*$/.test(str);
  if(got_data.type == "message" && (!is_encoded(got_data.content) || got_data.room_id == undefined)) return false;
  if(got_data.type == "create_room" && !is_encoded(got_data.name)) return false;
  if((got_data.type == "get_comment" || got_data.type == "button_update") && got_data.room_id == undefined) return false;
  return true;
}

function send_err(ws, message="エラーが発生しました",err=undefined){ //input: (クライエント, エラー内容) output: content_section_text
  const send_data = {
    type: "error",
    message: message
    // err: err //保安上
  }
  if(err) log("ERROR", `${message}: ${err}`); //クライアントには送らずサーバーのログにだけ残す
  ws.send(JSON.stringify(send_data));
}

function get_date_string(time=new Date()){ //input: (Dateオブジェクト, output: "_年_月_日_時_秒" 形式の文字列)
  const [year,month,date,hour,minute,second] =
    [time.getFullYear(),time.getMonth()+1,time.getDate(),time.getHours(),time.getMinutes(),time.getSeconds()];
  return year+"年"+month+"月"+date+"日"+hour+"時"+minute+"分"+second+"秒";
}

function get_date_string_for_db(time=Date.now()){ //input: (Dateオブジェクト, output: "2000-07-20 00:00:00" 形式の文字列)
  const year = time.getFullYear();
  const month = (time.getMonth()+1).toString().padStart(2,"0");
  const date = time.getDate().toString().padStart(2,"0");
  const hour = time.getHours().toString().padStart(2,"0");
  const minute = time.getMinutes().toString().padStart(2,"0");
  const second = time.getSeconds().toString().padStart(2,"0");
  return `${year}-${month}-${date} ${hour}:${minute}:${second}`;
}

server.listen(1138, ()=>{
  log("SERVER","WS server has started.");
});
