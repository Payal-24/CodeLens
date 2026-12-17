const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { JWT_SECRET } = require("../config/env");

function signAuthToken(user) {
    return jwt.sign(
        {
            userId: user._id,
            email: user.email,
        },
        JWT_SECRET,
        {
            expiresIn: "7d",
        }
    );
}

async function getUsers(req, res) {
    try {
        const users = await User.find();
        res.json(users);
    } catch (error) {
        console.log(error);
        res.status(500).json({
            message: "Failed to fetch users",
        });
    }
}

async function getProfile(req, res) {
    try {
        const user = await User.findById(req.user.userId).select("-password");

        if (!user) {
            return res.status(404).json({
                message: "User not found",
            });
        }

        res.json({
            message: "Protected API accessed successfully",
            user,
        });
    } catch (error) {
        console.log(error);
        res.status(500).json({
            message: "Server error",
        });
    }
}

async function signup(req, res) {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "Please fill all fields",
            });
        }

        const cleanEmail = email.trim().toLowerCase();
        const cleanName = name.trim();

        if (password.length < 6) {
            return res.status(400).json({
                message: "Password must be at least 6 characters long",
            });
        }

        const existingUser = await User.findOne({ email: cleanEmail });

        if (existingUser) {
            return res.status(409).json({
                message: "Account already exists with this email",
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = new User({
            name: cleanName,
            email: cleanEmail,
            password: hashedPassword,
        });

        await user.save();

        const token = signAuthToken(user);

        res.status(201).json({
            message: "Signup successful",
            token,
            user: {
                name: user.name,
                email: user.email,
            },
        });
    } catch (error) {
        console.log("SIGNUP ERROR:", error);
        res.status(500).json({
            message: "Signup failed. Please try again.",
        });
    }
}

async function login(req, res) {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Please fill all fields",
            });
        }

        const cleanEmail = email.trim().toLowerCase();
        const user = await User.findOne({ email: cleanEmail });

        if (!user) {
            return res.status(404).json({
                message: "User not found with this email",
            });
        }

        let isPasswordCorrect = false;
        try {
            isPasswordCorrect = await bcrypt.compare(password, user.password);
        } catch (e) {
            isPasswordCorrect = false;
        }

        // Support and auto-upgrade legacy plain text password
        if (!isPasswordCorrect && user.password === password) {
            isPasswordCorrect = true;
            try {
                user.password = await bcrypt.hash(password, 10);
                await user.save();
            } catch (err) {
                console.log("Password hash upgrade failed:", err);
            }
        }

        if (!isPasswordCorrect) {
            return res.status(401).json({
                message: "Invalid email or password",
            });
        }

        const token = signAuthToken(user);

        console.log("JWT TOKEN GENERATED FOR:", user.email);

        res.json({
            message: "Login successful",
            token,
            user: {
                name: user.name,
                email: user.email,
            },
        });
    } catch (error) {
        console.log("LOGIN ERROR:", error);
        res.status(500).json({
            message: "Login failed. Please try again.",
        });
    }
}

module.exports = {
    getUsers,
    getProfile,
    signup,
    login,
};
