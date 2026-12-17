module.exports = {
    PORT: process.env.PORT || 5000,
    MONGO_URI: process.env.MONGO_URI || "mongodb://127.0.0.1:27017/codelens",
    JWT_SECRET: process.env.JWT_SECRET || "codelens_secret_key",
};
