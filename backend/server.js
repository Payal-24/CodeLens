const express = require("express");
const cors = require("cors");

const connectDB = require("./config/db");
const { PORT } = require("./config/env");
const authRoutes = require("./routes/authRoutes");

connectDB();

const app = express();

app.use(cors());
app.use(express.json());

app.get("/", (req, res) => {
    res.send("CodeLens Backend is running!");
});

app.use("/api", authRoutes);

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
