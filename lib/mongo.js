const { MongoClient } = require("mongodb");

async function getDatabase() {
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI 환경변수가 설정되지 않았습니다.");
  }

  if (!globalThis.chiakMongoClientPromise) {
    const client = new MongoClient(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    globalThis.chiakMongoClientPromise = client.connect().catch((error) => {
      globalThis.chiakMongoClientPromise = undefined;
      throw error;
    });
  }

  const client = await globalThis.chiakMongoClientPromise;
  return client.db();
}

module.exports = { getDatabase };
