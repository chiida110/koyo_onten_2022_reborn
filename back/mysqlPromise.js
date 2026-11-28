const getConnection = (pool) => {
  return new Promise((resolve, reject) => {
    pool.getConnection((err,connection) => {
      if(err) reject(err);
      else resolve(connection);
    })
  });
}

const beginTransaction = (connection) => {
  return new Promise((resolve, reject) => {
    connection.beginTransaction((err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    })
  });
}

const query = (connection, statement, params) => {
  return new Promise((resolve, reject) => {
    connection.query(statement, params, (err, results, fields) => {
      if (err) {
        reject(err);
      } else {
        resolve(results, fields);
      }
    });
  });
}

const commit = (connection) => {
  return new Promise((resolve, reject) => {
    connection.commit((err) => {
      if (err) {
        reject(err);
      } else {
        resolve(err);
      }
    });
  });
};

const rollback = (connection, err) => {
  return new Promise((resolve, reject) => {
    connection.rollback(() => {
      reject(err);
    });
  });
};

const queryp = (pool,query_sentence="",all=false,arg=[]) => { //input: (プール, クエリ文, t=配列全体/f=0番目のみ, 引数の配列) output: (検索結果かその配列)
    return new Promise(async (resolve,reject) => {
      let connection;
      try {
        connection = await getConnection(pool);
        const res = await query(connection,query_sentence,arg);
        connection.release();

        //配列で帰ってきたら
        if(Array.isArray(res) && !all) resolve(res[0]);
        else resolve(res);
      } catch (err) {
        if(connection) connection.release(); //接続失敗時はconnectionがundefined
        reject(err);
      }
    });
};

module.exports = {
  getConnection: getConnection,
  beginTransaction: beginTransaction,
  query: query,
  commit: commit,
  rollback: rollback,
  queryp: queryp
};
