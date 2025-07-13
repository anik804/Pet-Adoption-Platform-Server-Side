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
    origin: ["https://pet-adoption-e1af6.web.app", "http://localhost:5173"],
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

    // await client.connect();

    const db = client.db("Pet-Adoption-Platform");
    const petsCollection = db.collection("Pets");
    const adoptionsCollection = db.collection("Adoptions");
    const donationCampaignsCollection = db.collection("DonationCampaigns");
    const usersCollection = db.collection("Users");
    const successStoriesCollection = db.collection("SuccessStories");
    // Save or update user on registration or login
    app.put("/users/:email", async (req, res) => {
      const email = req.params.email;
      const incomingUser = req.body;

      try {
        const existingUser = await usersCollection.findOne({ email });

        const updatedUser = {
          name: incomingUser.name,
          email: incomingUser.email,
          photo: incomingUser.photo || null,
          role: existingUser?.role || "user", // ✅ Keep existing role if any
        };

        const result = await usersCollection.updateOne(
          { email },
          { $set: updatedUser },
          { upsert: true }
        );

        res.send(result);
      } catch (error) {
        res
          .status(500)
          .send({ message: "Failed to save user", error: error.message });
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
        res.status(201).send({
          message: "Story added successfully",
          storyId: result.insertedId,
        });
      } catch (error) {
        res.status(500).send({ error: "Failed to add story" });
      }
    });

    // GET: Fetch all success stories
    app.get("/success-stories", async (req, res) => {
      try {
        const stories = await successStoriesCollection
          .find()
          .sort({ date: -1 })
          .toArray();
        res.send(stories);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch stories" });
      }
    });

    // ✅ GET all pets (with search, category filter, pagination, userId filter)
    // app.get("/pets", async (req, res) => {
    //   try {
    //     const search = req.query.search || "";
    //     const category = req.query.category || "";
    //     const userId = req.query.userId || "";
    //     const page = parseInt(req.query.page) || 1;
    //     const limit = parseInt(req.query.limit) || 20;
    //     const skip = (page - 1) * limit;

    //     const query = {
    //       name: { $regex: search, $options: "i" },
    //     };
    //     if (category) {
    //       query.category = category;
    //     }
    //     if (userId) {
    //       query.userId = userId;
    //     }

    //     const cursor = petsCollection
    //       .find(query)
    //       .sort({ date: -1 })
    //       .skip(skip)
    //       .limit(limit);
    //     const pets = await cursor.toArray();
    //     const total = await petsCollection.countDocuments(query);

    //     // ✅ Each pet already includes color and breed if stored properly
    //     res.send({
    //       pets,
    //       total,
    //       hasMore: skip + pets.length < total,
    //     });
    //   } catch (error) {
    //     res
    //       .status(500)
    //       .send({ message: "Failed to fetch pets", error: error.message });
    //   }
    // });
    app.get("/pets", async (req, res) => {
  try {
    const search = req.query.search || "";
    const category = req.query.category || "";
    const userId = req.query.userId || "";
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const query = {
      name: { $regex: search, $options: "i" },
      adopted: false, // ✅ Only include pets that are not adopted
    };

    if (category) {
      query.category = category;
    }
    if (userId) {
      query.userId = userId;
    }

    const cursor = petsCollection
      .find(query)
      .sort({ date: -1 })
      .skip(skip)
      .limit(limit);

    const pets = await cursor.toArray();
    const total = await petsCollection.countDocuments(query);

    res.send({
      pets,
      total,
      hasMore: skip + pets.length < total,
    });
  } catch (error) {
    res
      .status(500)
      .send({ message: "Failed to fetch pets", error: error.message });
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
        res
          .status(500)
          .send({ message: "Failed to update pet", error: error.message });
      }
    });

    // DELETE: Delete pet
    app.delete("/pets/:id", async (req, res) => {
      try {
        const petId = req.params.id;
        if (!ObjectId.isValid(petId)) {
          return res.status(400).send({ message: "Invalid pet ID" });
        }
        const result = await petsCollection.deleteOne({
          _id: new ObjectId(petId),
        });
        if (result.deletedCount === 0) {
          return res.status(404).send({ message: "Pet not found" });
        }
        res.send({ message: "Pet deleted successfully" });
      } catch (error) {
        res
          .status(500)
          .send({ message: "Failed to delete pet", error: error.message });
      }
    });

    app.get("/pets/:id", async (req, res) => {
      try {
        const petId = req.params.id;
        if (!ObjectId.isValid(petId)) {
          return res.status(400).send({ message: "Invalid pet ID" });
        }
        const pet = await petsCollection.findOne({ _id: new ObjectId(petId) });

        if (!pet) return res.status(404).send({ message: "Pet not found" });

        // ✅ Includes color and breed automatically
        res.send(pet);
      } catch (error) {
        res
          .status(500)
          .send({ message: "Failed to fetch pet", error: error.message });
      }
    });

    // updating it with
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
          petColor,
          petBreed,
          userId,
        } = req.body;

        if (
          !petImage ||
          !petName ||
          petAge == null ||
          !petCategory ||
          !petLocation ||
          !shortDescription ||
          !longDescription ||
          !petColor ||
          !petBreed ||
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
          color: petColor,
          breed: petBreed,
          userId,
          date: new Date(),
          adopted: false,
        };

        const result = await petsCollection.insertOne(newPet);
        console.log("✅ Pet added:", result.insertedId);
        res.status(201).send({
          message: "Pet added successfully",
          petId: result.insertedId,
        });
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

    // adoption request related
    // ✅ GET: Adoption requests for pets owned by a specific user
    app.get("/adoptions/owner/:ownerId", async (req, res) => {
      try {
        const { ownerId } = req.params;

        // Find all pets owned by this user
        const pets = await petsCollection.find({ userId: ownerId }).toArray();
        const petIds = pets.map((pet) => pet._id.toString());

        // Find adoption requests for these pets
        const requests = await adoptionsCollection
          .find({ petId: { $in: petIds }, status: { $ne: "accepted" } }) // Optional: show only pending requests
          .toArray();

        // Populate pet data in each request
        const enrichedRequests = await Promise.all(
          requests.map(async (req) => {
            const pet = pets.find((p) => p._id.toString() === req.petId);
            return {
              ...req,
              pet,
            };
          })
        );

        res.send(enrichedRequests);
      } catch (error) {
        res.status(500).send({ error: "Failed to fetch adoption requests" });
      }
    });
    // ✅ PATCH: Accept adoption request and update pet status
    app.patch("/adoptions/:id/accept", async (req, res) => {
      try {
        const requestId = req.params.id;
        if (!ObjectId.isValid(requestId)) {
          return res.status(400).send({ message: "Invalid request ID" });
        }

        // Find the adoption request
        const adoptionRequest = await adoptionsCollection.findOne({
          _id: new ObjectId(requestId),
        });
        if (!adoptionRequest) {
          return res
            .status(404)
            .send({ message: "Adoption request not found" });
        }

        const petId = adoptionRequest.petId;

        // Update the adoption request status
        await adoptionsCollection.updateOne(
          { _id: new ObjectId(requestId) },
          { $set: { status: "accepted" } }
        );

        // Update the pet's adopted status
        await petsCollection.updateOne(
          { _id: new ObjectId(petId) },
          { $set: { adopted: true } }
        );

        res.send({
          message: "Adoption request accepted and pet marked as adopted",
        });
      } catch (error) {
        res.status(500).send({ error: "Failed to accept request" });
      }
    });
    // patch
    // ✅ PATCH: Reject adoption request
    app.patch("/adoptions/:id/reject", async (req, res) => {
      try {
        const requestId = req.params.id;
        if (!ObjectId.isValid(requestId)) {
          return res.status(400).send({ message: "Invalid request ID" });
        }

        const result = await adoptionsCollection.updateOne(
          { _id: new ObjectId(requestId) },
          { $set: { status: "rejected" } }
        );

        if (result.modifiedCount === 0) {
          return res
            .status(404)
            .send({ message: "Adoption request not found" });
        }

        res.send({ message: "Adoption request rejected" });
      } catch (error) {
        res.status(500).send({ error: "Failed to reject request" });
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

      const campaign = await donationCampaignsCollection.findOne({
        _id: new ObjectId(id),
      });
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
          petName,
          maxDonation,
          lastDate,
          shortDescription,
          longDescription,
          createdAt,
          userId,
        } = req.body;

        if (
          !petImage ||
          !petName ||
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
          petName,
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
        res.status(201).send({
          message: "Donation campaign created",
          id: result.insertedId,
        });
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
        res
          .status(500)
          .send({ error: "Failed to fetch user's donation campaigns" });
      }
    });

    // my donation related
    const donationsCollection = db.collection("Donations");
    app.post("/donations", async (req, res) => {
      try {
        const { campaignId, amount, donorName, userId } = req.body;

        if (!ObjectId.isValid(campaignId) || !amount || !donorName || !userId) {
          return res.status(400).send({ error: "Invalid donation data" });
        }

        // Insert donation record for user
        await donationsCollection.insertOne({
          campaignId: new ObjectId(campaignId),
          userId,
          donorName,
          amount: parseFloat(amount),
          date: new Date(),
        });

        // Update campaign totals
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
          return res
            .status(404)
            .send({ message: "Donation campaign not found" });
        }

        res.send({ message: "Donation recorded successfully" });
      } catch (error) {
        console.error("Donation error:", error.message);
        res.status(500).send({ error: "Failed to record donation" });
      }
    });
    //by id
    app.get("/donations/user/:userId", async (req, res) => {
      try {
        const { userId } = req.params;
        if (!userId) return res.status(400).send({ error: "User ID required" });

        // Lookup donations by user
        const donations = await donationsCollection
          .aggregate([
            { $match: { userId } },
            {
              $lookup: {
                from: "DonationCampaigns",
                localField: "campaignId",
                foreignField: "_id",
                as: "campaign",
              },
            },
            { $unwind: "$campaign" },
            {
              $project: {
                _id: 1,
                amount: 1,
                donorName: 1,
                date: 1,
                campaignId: 1,
                petName: "$campaign.petName", // or use petImage field if exists
                petImage: "$campaign.petImage",
              },
            },
          ])
          .toArray();

        res.send(donations);
      } catch (error) {
        console.error("Error fetching donations by user:", error);
        res.status(500).send({ error: "Failed to fetch donations" });
      }
    });
    //refund
    app.post("/donations/refund", async (req, res) => {
      try {
        const { campaignId, donationId, amount, userId } = req.body;

        if (
          !ObjectId.isValid(campaignId) ||
          !ObjectId.isValid(donationId) ||
          !userId ||
          !amount
        ) {
          return res.status(400).send({ error: "Invalid refund data" });
        }

        // Remove donation document
        const donationResult = await donationsCollection.deleteOne({
          _id: new ObjectId(donationId),
          userId,
          campaignId: new ObjectId(campaignId),
        });

        if (donationResult.deletedCount === 0) {
          return res
            .status(404)
            .send({ error: "Donation not found or not authorized" });
        }

        // Update campaign: decrement donatedAmount and remove donation from array
        await donationCampaignsCollection.updateOne(
          { _id: new ObjectId(campaignId) },
          {
            $inc: { donatedAmount: -parseFloat(amount) },
            $pull: {
              donations: { donorName: userId, amount: parseFloat(amount) },
            }, // Optional: adjust criteria if needed
          }
        );

        res.send({ message: "Refund request processed, donation removed." });
      } catch (error) {
        console.error("Refund error:", error);
        res.status(500).send({ error: "Failed to process refund" });
      }
    });
    app.delete("/donation-campaigns/:id", async (req, res) => {
      try {
        const id = req.params.id;
        if (!ObjectId.isValid(id)) {
          return res.status(400).send({ message: "Invalid campaign ID" });
        }
        const result = await donationCampaignsCollection.deleteOne({
          _id: new ObjectId(id),
        });
        if (result.deletedCount === 0) {
          return res.status(404).send({ message: "Campaign not found" });
        }
        res.send({ message: "Campaign deleted successfully" });
      } catch (error) {
        res
          .status(500)
          .send({ message: "Failed to delete campaign", error: error.message });
      }
    });
    app.patch("/donation-campaigns/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const { paused } = req.body;
        if (!ObjectId.isValid(id)) {
          return res.status(400).send({ message: "Invalid campaign ID" });
        }
        const result = await donationCampaignsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { paused } }
        );
        if (result.matchedCount === 0) {
          return res.status(404).send({ message: "Campaign not found" });
        }
        res.send({ message: "Campaign updated successfully" });
      } catch (error) {
        res
          .status(500)
          .send({ message: "Failed to update campaign", error: error.message });
      }
    });

    //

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
        res
          .status(500)
          .send({ message: "Failed to fetch users", error: error.message });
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
        res.status(500).send({
          message: "Failed to update user role",
          error: error.message,
        });
      }
    });

    // ✅ Ping MongoDB
    // await db.command({ ping: 1 });
    // console.log("✅ Connected to MongoDB!");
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