import * as utf from "./utf.js";
import * as deco from "./decoration.js";

const range = 50;

const user = {
  cur_room: -1, //いるスレッドのID
  from: 1,
  to: range,
  changing_room: false,
  getting_comment: false,
  banned: false,
  muted: false,
  muted_until: 0,
  restricted: false,
  restricted_until: 0,
  location: "home",
  offline: false
}

if(document.cookie){
  document.cookie.split(";").forEach((data)=>{
      const array = data.trim().split("=");
      if(array[0] == "location"){
        user.location = array[1];
      } else if(array[0] == "cur_room"){
        user.cur_room = Number(array[1]);
      } else if(array[0] == "from"){
        user.from = Number(array[1]);
      } else if(array[0] == "to"){
        user.to = Number(array[1]);
      }
  });
}

let ws, first=true;
ws_connect();

let checkTimer = undefined, pingTimer = undefined;

function ws_connect(){
  if(!navigator.onLine){
    offline();
    return;
  }

  ws = new WebSocket(`wss://${location.hostname}:1138`);
  const sock = ws; //このws_connectで作ったソケット

  //接続チェック
  function checkConnection(){
    if(checkTimer != undefined) return;

    checkTimer = setTimeout(() => {
      checkTimer = undefined;
      if(ws.readyState != 1) return; //接続中・切断済みなら送らない
      ws.send(JSON.stringify({
        type:"ping"
      }));
      if(pingTimer == undefined){
        pingTimer = setTimeout(() => {
          pingTimer = undefined;
          reload();
        }, 3000);
      }
    }, 30000);
  }

  // 接続
  ws.addEventListener('open', ()=>{
    document.getElementById("comment_log").style.color = "gray";
    document.getElementById("comment_log").innerHTML = "接続しました";
    document.getElementById("home_log").style.color = "gray";
    document.getElementById("home_log").innerHTML = "接続しました";
    document.getElementById("room_log").style.color = "gray";
    document.getElementById("room_log").innerHTML = "接続しました";
    document.getElementById("report_log").style.color = "gray";
    document.getElementById("report_log").innerHTML = "接続しました";

    document.getElementById('home_show_rooms').disabled = false;
    document.getElementById('comment_show_rooms').disabled = false;
    document.getElementById('room_home').disabled = false;
    document.getElementById('comment_home').disabled = false;
    document.getElementById('report_comment').disabled = false;

    if(user.location == "room_list"){
      document.getElementById("comment_div").style.display = "none";
      document.getElementById("home_div").style.display = "none";
      document.getElementById("room_div").style.display = "flex";
      document.getElementById("report_div").style.display = "none";
      clear_room_list();
      get_room_list();
    } else if(user.location == "comment"){
      document.getElementById("comment_div").style.display = "flex";
      document.getElementById("home_div").style.display = "none";
      document.getElementById("room_div").style.display = "none";
      document.getElementById("report_div").style.display = "none";
      clear_comment();
      get_comment(user.cur_room,user.from,user.to);
    } else if(user.location == "report"){
      document.getElementById("comment_div").style.display = "none";
      document.getElementById("home_div").style.display = "none";
      document.getElementById("room_div").style.display = "none";
      document.getElementById("report_div").style.display = "block";
    } else { //home
      document.getElementById("comment_div").style.display = "none";
      document.getElementById("home_div").style.display = "block";
      document.getElementById("room_div").style.display = "none";
      document.getElementById("report_div").style.display = "none";
    }

    if(first){
      window.addEventListener('beforeunload', (e)=>{
        ws.close();
      });
      first = false;
    }

    // console.log('Socket 接続成功');
    ws.send(JSON.stringify({
      type:"ban_check",
    }));
    // get_comment(user.cur_room,user.from,user.to);
    // get_room_list();

    //接続確認
    checkConnection();
  });

  // サーバーからデータを受け取った場合の処理
  ws.addEventListener('message', (msg)=>{
      if(user.banned) return //BANは排除
      if(user.offline){
        user.offline = false;
        ws.close(); //再接続
      }

      const got_data = JSON.parse(msg.data);
      const container = document.getElementById("comment_container");
      const comment_log = document.getElementById("comment_log");
      const room_log = document.getElementById("room_log");
      const report_log = document.getElementById("report_log");

      switch(got_data.type){
        case "message":{
          comment_log.innerHTML = got_data.message;
          // console.log(got_data.message);
          break;
        }
        case "new_message":{
          const {room_id, comment_id, mine} = got_data;
          if(user.location != "comment") break; //コメント欄にいない時無視
          if(room_id != user.cur_room) break; //スレッド違うとき無視
          else if(comment_id > user.to){ //表示範囲を超えるとき
            if(mine){ //自分のコメントは表示
              user.from = Math.floor((comment_id-1)/range)*range+1;
              user.to = user.from+range-1;
              clear_comment();
              get_comment(user.cur_room,user.from,user.to);
            } else { //他人のときはボタン更新
              button_update(user.cur_room);
            }
          } else { //表示範囲超えないとき単体を読み込む
            get_comment(user.cur_room,got_data.comment_id,got_data.comment_id);
          }

          break;
        }
        case "get_comment":{
          comment_log.innerHTML = got_data.message;
          // console.log(got_data.message);
          if(!got_data.state) break;
          if(got_data.room_id != user.cur_room) break;

          const decoded_room_name = escape_raw(utf.decodeUTF16(utf.string_to_array(got_data.room_name)));
          const deco_room_name = deco.decorate(decoded_room_name);
          document.getElementById("cur_room").innerHTML = `#${got_data.room_id} ${deco_room_name}`;

          const comment = got_data.content;
          for(let i=0; i<comment.length; i++){
            const {id, time, user_id, content} = comment[i];
            const decoded = escape_raw(utf.decodeUTF16(utf.string_to_array(content)));
            const add_link = autolink(decoded, id);
            const add_reply = find_reply(add_link.str, id);
            const add_deco = deco.decorate(add_reply);
            container.insertAdjacentHTML("beforeend",`
              <div class="comment_div">
                <div class="comment_data">
                  <span class="comment_id">${id} </span>
                  <span class="date">${get_date_string(time)}: </span>
                  <span class="user_id">ID: ${user_id} </span>
                </div>
                <pre class="comment">${add_deco}</pre>
              </div>
            `);

            //リンクアラート
            for(let i=0; i<add_link.cnt; i++){
              document.getElementById(`link_${id}_${i}`).addEventListener("click",function(e){
                e.preventDefault();
                if(window.confirm(this.innerHTML + " に移動しようとしています。よろしいですか？")){
                  window.location.href = this.innerHTML;
                }
              });
            }

            const elements = Array.from(document.getElementsByClassName(`${id}_reply`));
            if(!elements.length) continue;
            else {
              elements.forEach((ele)=>{
                const val = ele.innerHTML;
                let num;
                if(val[0] == "&") num = zen_to_han(val.slice(8).toString());
                else num = zen_to_han(val.slice(2).toString());
                ele.addEventListener("click", ()=>{reply_guide(num)});
              });
            }
          }

          if(user.changing_room){ //スレッドを変えているとき
            user.changing_room = false;
            // document.getElementById(`room_${user.cur_room}`).disabled = true;
          }
          user.getting_comment = false;
          button_update(user.cur_room);
          set_cookie();

          break;
        }
        case "get_room_list":{
          room_log.innerHTML = got_data.message;
          // console.log(got_data.message);
          if(!got_data.state) break;
          const list = got_data.content;
          list.sort((a,b)=>{
            const score_a = (new Date().getTime() - new Date(a.last_comment).getTime() ) / (Math.sqrt(a.comments) || 1);
            const score_b = (new Date().getTime() - new Date(b.last_comment).getTime() ) / (Math.sqrt(b.comments) || 1);
            if(score_a < score_b) return -1;
            else if(score_a > score_b) return 1;
            else return 0;
          });

          for(let i=0; i<list.length; i++){
            const {id,name, comments, last_comment} = list[i];

            const decoded = escape_raw(utf.decodeUTF16(utf.string_to_array(name)));
            const add_deco = deco.decorate(decoded);
            const which_end = list.length == 1 ? "afterbegin" : "beforeend";
            document.getElementById("room_container").insertAdjacentHTML(which_end,`
              <button class="room_button" id="room_${id}">
                <p>#${id} <span class="room_name">${add_deco}</span></p>
                <span class="room_info">コメント数:${comments} 最終投稿:${get_date_string(last_comment)}</span>
              </button>
            `);
            document.getElementById(`room_${id}`).addEventListener("click", ()=>{
              clear_room_list();
              change_room(id);
            });
          }
          // document.getElementById(`room_${user.cur_room}`).disabled = true;
          break;
        }
        case "new_room":{
          room_log.innerHTML = got_data.message;
          get_room_list(got_data.room_id,got_data.room_id);
          break;
        }
        case "button_update":{
          const max = got_data.max;
          if(user.from == 1) document.getElementById("prev_button").disabled = true;
          else document.getElementById("prev_button").disabled = false;

          if(max <= user.to) document.getElementById("next_button").disabled = true;
          else document.getElementById("next_button").disabled = false;
          break;
        }
        case "create_room":{
          room_log.innerHTML = got_data.message;
          // console.log(got_data.message);
          if(!got_data.state) break;
          get_room_list(got_data.room_id,got_data.room_id);
          break;
        }
        case "banned":{
          Array.from(document.body.children).forEach((element)=>{
            document.body.removeChild(element);
          });
          user.banned = true;
          document.body.insertAdjacentHTML("afterbegin",`
            <div class="alert" id="ban_alart">
              <p>アクセスが制限されています</p>
              <p>${get_date_string(got_data.until)}まで</p>
              <p>理由:${utf.decodeUTF16(utf.string_to_array(got_data.reason))}</p>
            </div>
          `);
          break;
        }
        case "muted":{
          user.muted_until = got_data.until;
          if(user.muted_until > Date.now()){
            if(!user.muted){ //新規
              user.muted = true;
              document.getElementById("message_form").insertAdjacentHTML("beforebegin",`
                <div class="alert" id="mute_alart">
                  <p>コメントが制限されています</p>
                  <p id="muted_until_p">${get_date_string(got_data.until)}まで</p>
                  <p>理由:${utf.decodeUTF16(utf.string_to_array(got_data.reason))}</p>
                </div>
              `);
              break;
            } else { //更新
              user.muted_until = got_data.until;
              document.getElementById("muted_until_p").innerHTML = `${get_date_string(got_data.until)}まで`;
              break;
            }
          } else if(user.muted){
            document.getElementById("mute_alart").remove();
            user.muted = false;
            break;
          } else {
            break;
          }
        }
        case "restricted":{
          user.restricted_until = got_data.until;
          if(user.restricted_until > Date.now()){
            if(!user.restricted){
              user.restricted = true;
              document.getElementById("create_room_form").insertAdjacentHTML("beforebegin",`
                <div class="alert" id="restricted_alart">
                  <p>スレッドの作成は12時間に一回までです</p>
                  <p id="restricted_until_p">${get_date_string(got_data.until)}まで制限されます</p>
                </div>
              `);
              document.getElementById("room_notice").style.display = "none";
              break;
            } else { //更新
              user.restricted_until = got_data.until;
              document.getElementById("restricted_until_p").innerHTML = `${get_date_string(got_data.until)}まで制限されます`;
              break;
            }
          } else if(user.restricted){
            document.getElementById("restricted_alart").remove();
            document.getElementById("room_notice").style.display = "block";
            user.restricted = false;
            break;
          } else {
            break;
          }
        }
        case "report":{
          report_log.innerHTML = got_data.message;
          break;
        }
        case "ping":{
          // console.log("ping");
          if (pingTimer) {
            clearTimeout(pingTimer);
            pingTimer = undefined;
          }
          checkConnection();
          break;
        }
        // case "pong":{
        //   console.log("pong");
        //   ws.send(JSON.stringify({
        //     type:"pong"
        //   }));
        //   break;
        // }
        case "error":{ //break忘れたら流れてきます
          comment_log.innerHTML = got_data.message;
          room_log.innerHTML = got_data.message;
          report_log.innerHTML = got_data.message;
          // console.log(got_data.message);
          break;
        }
        default:
          console.log("例外: "+got_data.type);
      }
  });

  ws.addEventListener("close", ()=>{
    if(sock !== ws) return; //古いソケットの遅れたcloseは無視(reloadループ防止)
    if(!reloading) reload();
  });

}

let reloading = false;

function reload(){
  reloading = true;
  document.getElementById("comment_log").style.color = "red";
  document.getElementById("comment_log").innerHTML = "切断されました";
  document.getElementById("home_log").style.color = "red";
  document.getElementById("home_log").innerHTML = "切断されました";
  document.getElementById("room_log").style.color = "red";
  document.getElementById("room_log").innerHTML = "切断されました";
  document.getElementById("report_log").style.color = "red";
  document.getElementById("report_log").innerHTML = "切断されました";
  ws.close();
  setTimeout(() => {
    reloading = false;
      ws_connect();
    }, 1000
  );
}

function set_cookie(){ //input: none, output: none
  document.cookie = "location="+user.location+";Secure;Max-Age=86400";
  document.cookie = "cur_room="+user.cur_room+";Secure;Max-Age=86400";
  document.cookie = "from="+user.from+";Secure;Max-Age=86400";
  document.cookie = "to="+user.to+";Secure;Max-Age=86400";
}

function go_to_room_list(){ //input: none, output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  document.getElementById("comment_div").style.display = "none";
  document.getElementById("home_div").style.display = "none";
  document.getElementById("room_div").style.display = "flex";
  document.getElementById("report_div").style.display = "none";
  document.getElementById("cur_room").innerHTML = "　";
  user.cur_room = -1;
  user.location = "room_list";
  set_cookie();
  clear_comment();
  get_room_list();
}

function go_home(){ //input: none, output: none
  if(!navigator.onLine) offline();
  document.getElementById("comment_div").style.display = "none";
  document.getElementById("home_div").style.display = "block";
  document.getElementById("room_div").style.display = "none";
  document.getElementById("report_div").style.display = "none";
  document.getElementById("cur_room").innerHTML = "　";
  user.cur_room = -1;
  user.location = "home";
  set_cookie();
  clear_room_list();
  clear_comment();
}

function go_to_report(){ //input: none, output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  document.getElementById("comment_div").style.display = "none";
  document.getElementById("home_div").style.display = "none";
  document.getElementById("room_div").style.display = "none";
  document.getElementById("report_div").style.display = "block";
  user.location = "report";
  clear_comment();
  set_cookie();
}

function post_comment(){ //input: none, output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  const content = htmlspecialchars(document.getElementById("message_content").value);
  if(content == "") return;
  document.getElementById("message_counter").innerHTML = "0/256";
  document.getElementById("message_content").value = "";
  const encoded = utf.array_to_string(utf.encodeUTF16(content));
  ws.send(JSON.stringify({
    type:"message",
    content: encoded,
    room_id: user.cur_room
  }));
}

function name_submit(){ //input: none, output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  const name = htmlspecialchars(document.getElementById("room_name").value);
  if(name == "") return;
  document.getElementById("name_counter").innerHTML = "0/32";
  document.getElementById("room_name").value = "";
  const encoded = utf.array_to_string(utf.encodeUTF16(name));

  ws.send(JSON.stringify({
    type:"create_room",
    name: encoded
  }));
}

function report_submit(){ //input: none, output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  const content = document.getElementById("report_content").value;
  if(content == "") return;
  document.getElementById("report_counter").innerHTML = "0/1000";
  document.getElementById("report_content").value = "";

  ws.send(JSON.stringify({
    type:"report",
    content: content
  }));
}

function get_comment(room_id,from=0,to=undefined){ //input: (スレッドid, 最初のcommentID, 最後のcommentID(任意)) output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  if(user.location != "comment") return;

  user.getting_comment = true;
  ws.send(JSON.stringify({
    type:"get_comment",
    room_id: room_id,
    from: from,
    to: to
  }));
}

function get_room_list(from=0, to=undefined){ //input (最初のスレッドID, 最後のスレッドID(任意)) output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  if(user.location != "room_list") return;

  ws.send(JSON.stringify({
    type:"get_room_list",
    from: from,
    to: to
  }));
}

function clear_comment(){ //input: none, output: none
  const container = document.getElementById("comment_container");
  const clone = container.cloneNode(false);
  container.parentNode.replaceChild(clone, container);
}

function clear_room_list(){ //input: none, output: none
  const container = document.getElementById("room_container");
  const clone = container.cloneNode(false);
  container.parentNode.replaceChild(clone, container);
}

function button_update(room_id){
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  ws.send(JSON.stringify({
    type: "button_update",
    room_id: room_id
  }));
}

function change_room(room_id,from=1,to=range){ //input: (変更先のroom_id,from,to), output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  if(user.changing_room) return;
  user.changing_room = true;
  document.getElementById("comment_div").style.display = "flex";
  document.getElementById("home_div").style.display = "none";
  document.getElementById("room_div").style.display = "none";
  document.getElementById("report_div").style.display = "none";
  // document.getElementById(`room_${user.cur_room}`).disabled = false;
  user.cur_room = room_id;
  user.from = from;
  user.to = to;
  user.location = "comment";

  get_comment(room_id,user.from,user.to);
}

function next_comment(){ //input: none, output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  if(user.getting_comment) return;
  user.from += range;
  user.to += range;
  clear_comment();
  get_comment(user.cur_room,user.from,user.to);
}

function prev_comment(){ //input: none, output: none
  if(ws.readyState != 1){
    if(ws.readyState != 0) reload();
    return;
  }

  if(!navigator.onLine){
    offline();
    return;
  }
  if(user.getting_comment) return;
  if(user.from == 1) return;
  user.from -= range;
  user.to -= range;
  clear_comment();
  get_comment(user.cur_room,user.from,user.to);
}

function get_date_string(time){ //input: (時間文字列), output: ("_年_月_日_時_秒" 形式の文字列)
  const time2 = new Date(time);
  const [year,month,date,hour,minute,second] =
    [time2.getFullYear(),time2.getMonth()+1,time2.getDate(),time2.getHours(),time2.getMinutes(),time2.getSeconds()];
  return year+"年"+month+"月"+date+"日"+hour+"時"+minute+"分"+second+"秒";
}

function escape_raw(text=""){ //input: (DBから復号した文字列) output: (生のHTML記号だけを無害化した文字列)
  //正規の投稿は送信時にhtmlspecialchars済みなので&はそのまま(表示は変わらない)
  //WebSocketに直接送られた生の<script>等だけを無害化する(保存型XSS対策)
  return text.replace(/[<>"'`]/g, (match)=>{
    return {
      '"': '&quot;',
      "'": '&#x27;',
      '`': '&#x60;',
      '<': '&lt;',
      '>': '&gt;',
    }[match]
  });
}

function htmlspecialchars(unsafeText=""){ //input: (文字列) output: (安全な文字列)
  if(typeof unsafeText !== 'string') return unsafeText;
  return unsafeText.replace(/[&'`"<>]/g,
    (match)=>{
      return {
        '&': '&amp;',
        "'": '&#x27;',
        '`': '&#x60;',
        '"': '&quot;',
        '<': '&lt;',
        '>': '&gt;',
      }[match]
    }
  )
}

function autolink(str, id) { //input: (文字列, id) output: {リンクを貼った文字列, 数}
    let cnt = 0; //登場回数
    const regexp_url = /((h?)(ttps?:\/\/[a-zA-Z0-9.\-_@:/~?%&;=+#',()*!]+))/g; // ']))/;
    const regexp_makeLink = (all, url, h, href)=>{
        cnt++;
        return `<a href="h${href}" id="link_${id}_${cnt-1}">h${href}</a>`;
    }

    return {str:str.replace(regexp_url, regexp_makeLink), cnt: cnt};
}

function zen_to_han(str) { //input: (全角入の文字列) output: (半角のみの文字列)
    return str.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (s)=>{
        return String.fromCharCode(s.charCodeAt(0) - 0xFEE0);
    });
}

function find_reply(str,id){ //input: (コメント,コメントID) output: (返信のaタグ付きの文字列)
  const pattern = /(?:&gt;|＞){2}([0-9０-９]+)/g;
  const make_button = (all,num)=>{
    const num_han = zen_to_han(num);
    if(num_han == 0 || num_han >= id) return `${all}`;
    return `<span class="${id}_reply reply">${all}</span>`;
  }
  return str.replace(pattern, make_button);
}

function reply_guide(num){
  if(num < user.from){ //表示範囲を超えるとき
    user.from = Math.floor((num-1)/range)*range+1;
    user.to = user.from+range-1;
    clear_comment();
    get_comment(user.cur_room,user.from,user.to);
  }
}

function offline(){
  document.getElementById("comment_log").style.color = "red";
  document.getElementById("comment_log").innerHTML = "オフラインです インターネットに接続して再読み込みして下さい";
  document.getElementById("home_log").style.color = "red";
  document.getElementById("home_log").innerHTML = "オフラインです インターネットに接続して再読み込みして下さい";
  document.getElementById("room_log").style.color = "red";
  document.getElementById("room_log").innerHTML = "オフラインです インターネットに接続して再読み込みして下さい";
  user.offline = true;
}

//イベント登録系
document.addEventListener('DOMContentLoaded',()=>{
  const vh=window.innerHeight;
  document.getElementById('room_div').style.height=vh+'px';
  document.getElementById('comment_div').style.height=vh+'px';
  document.getElementById('home_show_rooms').disabled = true;
  document.getElementById('comment_show_rooms').disabled = true;
  document.getElementById('room_home').disabled = true;
  document.getElementById('comment_home').disabled = true;
  document.getElementById('report_comment').disabled = true;

  document.getElementById("home_show_rooms").addEventListener("click",go_to_room_list);
  document.getElementById("comment_show_rooms").addEventListener("click",go_to_room_list);
  document.getElementById("comment_home").addEventListener("click",go_home);
  document.getElementById("room_home").addEventListener("click",go_home);
  document.getElementById("report_button").addEventListener("click",go_to_report);
  document.getElementById("report_comment").addEventListener("click",()=>{change_room(user.cur_room,user.from,user.to);});
  document.getElementById("message_submit").addEventListener("click", post_comment);
  document.getElementById("name_submit").addEventListener("click", name_submit);
  document.getElementById("report_submit").addEventListener("click", report_submit);
  document.getElementById("room_name").addEventListener("input", function(){
    const len = this.value.length;
    document.getElementById("name_counter").innerHTML = `${len}/32`;
    if(len > 32) document.getElementById("name_submit").disabled = true;
    else document.getElementById("name_submit").disabled = false;
  });
  document.getElementById("message_content").addEventListener("input", function(){
    const len = this.value.length;
    document.getElementById("message_counter").innerHTML = `${len}/256`;
    if(len > 256) document.getElementById("message_submit").disabled = true;
    else document.getElementById("message_submit").disabled = false;
  });
  document.getElementById("report_content").addEventListener("input", function(){
    const len = this.value.length;
    document.getElementById("report_counter").innerHTML = `${len}/1000`;
    if(len > 1000) document.getElementById("report_submit").disabled = true;
    else document.getElementById("report_submit").disabled = false;
  });
  document.getElementById("next_button").innerHTML = `次${range}コメ>>`;
  document.getElementById("prev_button").innerHTML = `<<前${range}コメ`;
  document.getElementById("next_button").addEventListener("click", next_comment);
  document.getElementById("prev_button").addEventListener("click", prev_comment);

  //ダブルクリックズーム防止
  // document.addEventListener("dblclick", (e)=>{ e.preventDefault();}, { passive: false });
});
