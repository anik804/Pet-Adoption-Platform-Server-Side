require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const stripe = require("stripe")(process.env.PAYMENT_KEY);

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(
  cors({
    origin: "http://localhost:5173", // ✅ replace with your frontend URL in production
    credentials: true,
  })
);
app.use(express.json());

// MongoDB setup
const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.rskxabk.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function run() {
  try {
    await client.connect();
    const db = client.db("Pet-Adoption-Platform");
    const petsCollection = db.collection("Pets");
    const adoptionsCollection = db.collection("Adoptions");
    const donationCampaignsCollection = db.collection("DonationCampaigns");
    const usersCollection = db.collection("Users");
    const successStoriesCollection = db.collection("SuccessStories");

    // Save or update user on registration or login
    app.put("/users/:email", async (req, res) => {
      const email = req.params.email;
      const user = req.body;
      try {
        const filter = { email: email };
        const updateDoc = {
          $set: user,
        };
        const options = { upsert: true };
        const result = await usersCollection.updateOne(filter, updateDoc, options);
        res.send(result);
      } catch (error) {
        res.status(500).send({ message: "Failed to save user", error: error.message });
      }
    });

    // POST: Add new success story
    app.post("/success-stories", async (req, res) => {
      try {
        const { userId, name, story, image } = req.body;

        if (!userId || !name || !story) {
          return res.status(400).send({ error: "Missing required fields" });
        }

        const newStory = {
          userId,
          name,
          story,
          image: image || null,
          date: new Date(),
        };

        const result = await successStoriesCollection.insertOne(newStory);
        res.status(201).send({ message: "Story added successfully", storyId: result.insertedId });
      } catch (error) {
        res.status(500).send({ error: "Failed to add story" });
      }
    });

    // GET: Fetch all success stories
    app.get("/success-stories", async (req, res) => {
      try {
        const stories = await successStoriesCollection.find().sort({ date: -1 }).toArray();
        res.send(stories);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch stories" });
      }
    });

    // ✅ GET all pets (with search, category filter, pagination, userId filter)
    app.get("/pets", async (req, res) => {
      try {
        const search = req.query.search || "";
        const category = req.query.category || "";
        const userId = req.query.userId || "";
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 6;
        const skip = (page - 1) * limit;

        const query = {
          name: { $regex: search, $options: "i" },
        };
        if (category) {
          query.category = category;
        }
        if (userId) {
          query.userId = userId;
        }

        const cursor = petsCollection.find(query).sort({ date: -1 }).skip(skip).limit(limit);
        const pets = await cursor.toArray();
        const total = await petsCollection.countDocuments(query);

        res.send({
          pets,
          total,
          hasMore: skip + pets.length < total,
        });
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch pets", error: error.message });
      }
    });
    
    // PATCH: Update pet (e.g., adoption status)
    app.patch("/pets/:id", async (req, res) => {
      try {
        const petId = req.params.id;
        if (!ObjectId.isValid(petId)) {
          return res.status(400).send({ message: "Invalid pet ID" });
        }
        const updateData = req.body;
        const result = await petsCollection.updateOne(
          { _id: new ObjectId(petId) },
          { $set: updateData }
        );
        if (result.matchedCount === 0) {
          return res.status(404).send({ message: "Pet not found" });
        }
        res.send({ message: "Pet updated successfully" });
      } catch (error) {
        res.status(500).send({ message: "Failed to update pet", error: error.message });
      }
    });

    // DELETE: Delete pet
    app.delete("/pets/:id", async (req, res) => {
      try {
        const petId = req.params.id;
        if (!ObjectId.isValid(petId)) {
          return res.status(400).send({ message: "Invalid pet ID" });
        }
        const result = await petsCollection.deleteOne({ _id: new ObjectId(petId) });
        if (result.deletedCount === 0) {
          return res.status(404).send({ message: "Pet not found" });
        }
        res.send({ message: "Pet deleted successfully" });
      } catch (error) {
        res.status(500).send({ message: "Failed to delete pet", error: error.message });
      }
    });

    // ✅ GET single pet by ID
    app.get("/pets/:id", async (req, res) => {
      try {
        const petId = req.params.id;
        if (!ObjectId.isValid(petId)) {
          return res.status(400).send({ message: "Invalid pet ID" });
        }
        const pet = await petsCollection.findOne({ _id: new ObjectId(petId) });
        if (!pet) return res.status(404).send({ message: "Pet not found" });
        res.send(pet);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch pet", error: error.message });
      }
    });

    // ✅ POST: Add new pet
    app.post("/pets", async (req, res) => {
      try {
        const {
          petImage,
          petName,
          petAge,
          petCategory,
          petLocation,
          shortDescription,
          longDescription,
          userId,
        } = req.body;

        // Validate required fields
        if (
          !petImage ||
          !petName ||
          petAge == null ||
          !petCategory ||
          !petLocation ||
          !shortDescription ||
          !longDescription ||
          !userId
        ) {
          return res.status(400).send({ error: "Missing required pet fields" });
        }

        const newPet = {
          petImage,
          name: petName,
          age: Number(petAge),
          category: petCategory,
          location: petLocation,
          shortDescription,
          longDescription,
          userId,
          date: new Date(),
          adopted: false,
        };

        const result = await petsCollection.insertOne(newPet);
        console.log("✅ Pet added:", result.insertedId);
        res.status(201).send({ message: "Pet added successfully", petId: result.insertedId });
      } catch (error) {
        console.error("❌ Error adding pet:", error);
        res.status(500).send({ error: "Failed to add pet" });
      }
    });

    // ✅ POST: Adoption request
    app.post("/adoptions", async (req, res) => {
      try {
        const adoption = req.body;
        if (!adoption.petId || !adoption.userEmail) {
          return res.status(400).send({ error: "Missing required fields" });
        }
        const result = await adoptionsCollection.insertOne(adoption);
        res.send({ success: true, insertedId: result.insertedId });
      } catch (error) {
        res.status(500).send({ error: "Failed to save adoption request" });
      }
    });

    // ✅ Stripe PaymentIntent
    app.post("/create-payment-intent", async (req, res) => {
      const { amount } = req.body;
      try {
        const paymentIntent = await stripe.paymentIntents.create({
          amount: amount * 100,
          currency: "usd",
        });
        res.send(paymentIntent.client_secret);
      } catch (err) {
        console.error("Stripe Error:", err);
        res.status(500).send({ error: "Payment failed" });
      }
    });

    // ✅ POST: Record donation
    app.post("/donations", async (req, res) => {
      try {
        const { campaignId, amount, donorName } = req.body;

        if (!ObjectId.isValid(campaignId) || !amount || !donorName) {
          return res.status(400).send({ error: "Invalid donation data" });
        }

        const result = await donationCampaignsCollection.updateOne(
          { _id: new ObjectId(campaignId) },
          {
            $inc: { donatedAmount: parseFloat(amount) },
            $push: {
              donations: {
                donorName,
                amount: parseFloat(amount),
                date: new Date(),
              },
            },
          }
        );

        if (result.modifiedCount === 0) {
          return res.status(404).send({ message: "Donation campaign not found" });
        }

        res.send({ message: "Donation recorded successfully" });
      } catch (error) {
        console.error("Donation error:", error.message);
        res.status(500).send({ error: "Failed to record donation" });
      }
    });

    // ✅ GET: All donation campaigns
    app.get("/donation-campaigns", async (req, res) => {
      try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 6;
        const skip = (page - 1) * limit;

        const total = await donationCampaignsCollection.countDocuments();
        const campaigns = await donationCampaignsCollection
          .find()
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .toArray();

        res.send({
          campaigns,
          hasMore: skip + campaigns.length < total,
        });
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch donation campaigns" });
      }
    });

    // ✅ GET: Single donation campaign
    app.get("/donation-campaigns/:id", async (req, res) => {
      const { id } = req.params;
      if (!ObjectId.isValid(id)) {
        return res.status(400).send({ error: "Invalid ID" });
      }

      const campaign = await donationCampaignsCollection.findOne({ _id: new ObjectId(id) });
      if (!campaign) {
        return res.status(404).send({ error: "Campaign not found" });
      }

      res.send(campaign);
    });

    // ✅ POST: Create new donation campaign
    app.post("/donation-campaigns", async (req, res) => {
      try {
        const {
          petImage,
          maxDonation,
          lastDate,
          shortDescription,
          longDescription,
          createdAt,
          userId,
        } = req.body;

        if (
          !petImage ||
          !maxDonation ||
          !lastDate ||
          !shortDescription ||
          !longDescription ||
          !createdAt ||
          !userId
        ) {
          return res.status(400).send({ error: "Missing required fields" });
        }

        const newCampaign = {
          petImage,
          maxDonation: Number(maxDonation),
          lastDate: new Date(lastDate),
          shortDescription,
          longDescription,
          createdAt: new Date(createdAt),
          userId,
          donatedAmount: 0,
          donations: [],
          paused: false,
        };

        const result = await donationCampaignsCollection.insertOne(newCampaign);
        res.status(201).send({ message: "Donation campaign created", id: result.insertedId });
      } catch (error) {
        console.error("Error creating donation campaign:", error);
        res.status(500).send({ error: "Failed to create donation campaign" });
      }
    });

    // ✅ GET: Donation campaigns by userId
    app.get("/donation-campaigns/user/:userId", async (req, res) => {
      try {
        const { userId } = req.params;
        const campaigns = await donationCampaignsCollection
          .find({ userId })
          .sort({ createdAt: -1 })
          .toArray();
        res.send(campaigns);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch user's donation campaigns" });
      }
    });

    // New API: GET all users or user by email
    app.get("/users", async (req, res) => {
      try {
        const email = req.query.email;
        let query = {};
        if (email) {
          query = { email: email };
        }
        const users = await usersCollection.find(query).toArray();
        res.send(users);
      } catch (error) {
        res.status(500).send({ message: "Failed to fetch users", error: error.message });
      }
    });

    // New API: PATCH update user role to admin
    app.patch("/users/:id/admin", async (req, res) => {
      try {
        const userId = req.params.id;
        if (!ObjectId.isValid(userId)) {
          return res.status(400).send({ message: "Invalid user ID" });
        }
        const result = await usersCollection.updateOne(
          { _id: new ObjectId(userId) },
          { $set: { role: "admin" } }
        );
        if (result.matchedCount === 0) {
          return res.status(404).send({ message: "User not found" });
        }
        res.send({ message: "User role updated to admin" });
      } catch (error) {
        res.status(500).send({ message: "Failed to update user role", error: error.message });
      }
    });

    // ✅ Ping MongoDB
    await db.command({ ping: 1 });
    console.log("✅ Connected to MongoDB!");
  } catch (err) {
    console.error("MongoDB connection error:", err);
  }
}

run().catch(console.dir);

// Root route
app.get("/", (req, res) => {
  res.send("Welcome to the Pet-Adoption-Platform Server..!");
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
});
