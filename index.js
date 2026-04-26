require("dotenv").config();

const express = require("express");
const app = express();
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const cors = require("cors");
const bcrypt = require("bcrypt");

// Cloudinary
const { CloudinaryStorage } = require("multer-storage-cloudinary");
const cloudinary = require("cloudinary").v2;

app.use(express.json());
app.use(cors({
  origin: process.env.FRONTEND_URL,
  credentials: true
}));

// --------------------- DATABASE ---------------------
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB Connected ✅"))
  .catch((err) => console.log("MongoDB Error ❌", err));

// --------------------- CLOUDINARY CONFIG ---------------------
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Multer Cloudinary Storage
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: "ecommerce_products",
    allowed_formats: ["jpg", "png", "jpeg", "webp"],
  },
});

const upload = multer({ storage });

// --------------------- ROUTES ---------------------
app.get("/", (req, res) => {
  res.send("API Running ✅");
});

// --------------------- IMAGE UPLOAD ---------------------
app.post("/upload", upload.array("product", 4), (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: 0,
        message: "No file uploaded",
      });
    }

    const imageUrls = req.files.map(file => file.path);

    res.json({
      success: 1,
      image_urls: imageUrls,
    });

  } catch (error) {
    console.log(error);
    res.status(500).json({ success: 0, message: "Upload failed" });
  }
});

// --------------------- MODELS ---------------------
const productSchema = new mongoose.Schema({
  id: Number,
  name: String,
  images: [String],
  category: String,
  new_price: Number,
  old_price: Number,
  date: { type: Date, default: Date.now },
  available: { type: Boolean, default: true },
  size: { type: [String], default: ["S","M","L","XL","XXL"] }
});

const Product = mongoose.model("Product", productSchema);

const userSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true },
  password: String,
  cartData: Object,
  date: { type: Date, default: Date.now }
});

const User = mongoose.model("User", userSchema);

const orderSchema = new mongoose.Schema({
  firstName: String,
  lastName: String,
  email: String,
  phone: String,
  address: String,
  apartment: String,
  city: String,
  postalCode: String,
  state: String,
  country: String,
  payment: String,
  products: [{ id: String, size: String, quantity: Number }],
  createdAt: { type: Date, default: Date.now }
});

const Order = mongoose.model("Order", orderSchema);

// --------------------- PRODUCT APIs ---------------------
app.post('/addproduct', async (req, res) => {
  try {
    const last = await Product.findOne().sort({ id: -1 });
    const id = last ? last.id + 1 : 1;

    const product = new Product({ ...req.body, id });
    await product.save();

    res.json({ success: true });

  } catch (err) {
    res.status(500).json({ success: false });
  }
});

app.post('/removeproduct', async (req, res) => {
  await Product.findOneAndDelete({ id: req.body.id });
  res.json({ success: true });
});

app.get('/allproducts', async (req, res) => {
  const products = await Product.find({});
  res.json(products);
});

app.get('/newcollection', async (req, res) => {
  const products = await Product.find().sort({ date: -1 }).limit(8);
  res.json(products);
});

app.get('/popularinwomen', async (req, res) => {
  const products = await Product.find({ category: "women" }).limit(4);
  res.json(products);
});

// --------------------- AUTH ---------------------
app.post('/signup', async (req, res) => {
  try {
    const exists = await User.findOne({ email: req.body.email });
    if (exists) return res.json({ success: false });

    let cart = {};
    for (let i = 0; i < 300; i++) cart[i] = 0;

    const hashed = await bcrypt.hash(req.body.password, 10);

    const user = new User({
      name: req.body.name,
      email: req.body.email,
      password: hashed,
      cartData: cart
    });

    await user.save();

    const token = jwt.sign({ user: { id: user.id } }, process.env.JWT_SECRET);

    res.json({ success: true, token });

  } catch {
    res.status(500).json({ success: false });
  }
});

app.post('/login', async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) return res.json({ success: false });

  const match = await bcrypt.compare(req.body.password, user.password);
  if (!match) return res.json({ success: false });

  const token = jwt.sign({ user: { id: user.id } }, process.env.JWT_SECRET);

  res.json({ success: true, token });
});

// --------------------- MIDDLEWARE ---------------------
const fetchuser = (req, res, next) => {
  const token = req.header("token");
  if (!token) return res.status(401).send();

  try {
    const data = jwt.verify(token, process.env.JWT_SECRET);
    req.user = data.user;
    next();
  } catch {
    res.status(401).send();
  }
};

// --------------------- CART ---------------------
app.post('/addtocart', fetchuser, async (req, res) => {
  let user = await User.findById(req.user.id);
  user.cartData[req.body.itemid] += 1;
  await User.findByIdAndUpdate(req.user.id, { cartData: user.cartData });
  res.json({ success: true });
});

app.post('/removefromcart', fetchuser, async (req, res) => {
  let user = await User.findById(req.user.id);
  if (user.cartData[req.body.itemid] > 0) {
    user.cartData[req.body.itemid] -= 1;
    await User.findByIdAndUpdate(req.user.id, { cartData: user.cartData });
  }
  res.json({ success: true });
});

app.post('/getcart', fetchuser, async (req, res) => {
  let user = await User.findById(req.user.id);
  res.json(user.cartData);
});

// --------------------- ORDERS ---------------------
app.post("/place-order", async (req, res) => {
  const order = new Order(req.body);
  await order.save();
  res.json({ success: true });
});

app.get('/allorders', async (req, res) => {
  const orders = await Order.find({});
  res.json(orders);
});

// --------------------- EXPORT (VERCEL) ---------------------
module.exports = app;