const express = require("express");
const authenticateToken = require("../middleware/authMiddleware");
const {
    getUsers,
    getProfile,
    signup,
    login,
} = require("../controllers/authController");

const router = express.Router();

router.get("/users", getUsers);
router.get("/profile", authenticateToken, getProfile);
router.post("/signup", signup);
router.post("/login", login);

module.exports = router;
