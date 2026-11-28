-- 甲陽掲示板 DB初期化用
-- 使い方: mysql -u root -p < schema.sql
-- 文字列(スレッド名・投稿内容・理由)はクライアントでUTF-16に変換した数値列("121,93,0,32,...")で保存される

create database if not exists chat default character set utf8mb4;
use chat;

-- ユーザーごとのBAN・MUTE・スレッド作成制限
create table if not exists user_state (
  user_ip varchar(45) primary key,
  banned_until datetime null,
  ban_reason varchar(2048) null,
  muted_until datetime null,
  mute_reason varchar(2048) null,
  restricted_until datetime null
);

-- スレッド一覧 (スレッドごとに room_{id} テーブルがある)
create table if not exists room_list (
  id int auto_increment primary key,
  name varchar(1024),
  comments int not null default 0,
  last_comment timestamp not null default current_timestamp on update current_timestamp,
  created_by varchar(45)
);

-- 最初のスレッド #0 (元の掲示板と同じくIDは0から始まる)
set @old_sql_mode = @@session.sql_mode;
set session sql_mode = concat(@@session.sql_mode, ',NO_AUTO_VALUE_ON_ZERO');
insert ignore into room_list (id, name, created_by) values (0, '121,93,0,32,99,178,121,58,103,127,91,140,98,16', 'admin'); -- 「祝 掲示板完成」
set session sql_mode = @old_sql_mode;

-- wss.js の create_room と同じ定義
create table if not exists room_0 (
  id int auto_increment primary key,
  content varchar(2048),
  user_ip varchar(45),
  user_id varchar(8),
  time timestamp not null default current_timestamp
);
