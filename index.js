/* 
This file is the main server for the app. It handles all routes, 
database connections, login sessions, and page rendering.

- Loads environment variables (dotenv) for database settings and secrets.
- Creates an Express web server and connects to PostgreSQL using Knex.
- Sets up EJS so HTML pages can receive dynamic data.
- Enables sessions so users can log in and stay logged in.
- Defines routes to:
    • show the Pokémon list
    • show members
    • log in / log out
    • search Pokémon
    • add a user
    • edit a user
    • delete a user (managers only)
- Starts the server on port 3000 (or whatever PORT is set).

In short: this file is the “brain” of your app — it controls the website, 
talks to the database, and sends the right pages back to the browser.
*/


// Load environment variables
// We use 'dotenv' so our database login and settings are stored in a separate 
// file instead of inside our code. That makes it safer and easier to change per machine.
require('dotenv').config();


const express = require("express"); // Imports Express, the framework we use to build the web server and define routes.
const path = require("path"); // Built-in Node module for working with file paths in a safe, cross-platform way.
const knex = require("knex")({ 
  client: "pg", // tells Knex we're using PostgreSQL.
  connection: {
    host : process.env.DB_HOST || "localhost",
    user : process.env.DB_USER || "postgres",
    password : process.env.DB_PASSWORD || "admin",
    database : process.env.DB_NAME || "mtc",
    port : process.env.DB_PORT || 5432,
    ssl: { rejectUnauthorized: false }
  }
}); // Knex allows you to talk to the Database. We set up Knex here so we can 
// talk to our PostgreSQL database using JavaScript instead of raw SQL everywhere

// app is our web server. port is where it listens for requests (like the ‘door’ number).
const app = express(); // Creates an Express app object. Almost everything (routes, middleware) gets attached to this.
const port = process.env.PORT || 3000; // Server listening on port 3000

// EJS lets us mix HTML with dynamic data. These lines tell Express to use EJS and where to find our page templates.
app.set("view engine", "ejs"); // Tells Express: “When we call res.render(...), use EJS files to build the HTML
app.set("views", path.join(__dirname, "views")); // Tells Express where the EJS templates live.

// Middleware to parse form data
app.use(express.urlencoded({ extended: true })); // This line lets us read form inputs easily with req.body.whatever
app.use(express.static("public"));

const session = require("express-session");

//Without sessions, every request is independent.
// Sessions allow your app to remember:
// which user logged in
// their username
// their manager/user level
// whether they are authenticated
// any temporary data you need
app.use(
  // This enables sessions in your Express app.
 // Without sessions, your login system does not work — period.
  session({
    secret: process.env.SESSION_SECRET || 'fallback-secret-key',
    resave: false,
    saveUninitialized: false,
  })
);

// ---- ROUTES ----

app.get("/", async (req, res) => {
  // Check if user is logged in
  if (!req.session.isLoggedIn) {
    return res.render("login", { error_message: "" });
  }

  try {
    // Render once with both sets of data
    // Take the EJS template named index.ejs, fill in its variables, and send the finished HTML to the browser.”
    res.render("index");
    // That’s the data object you’re sending to the EJS page.

  } catch (err) {
    console.error("Error fetching Pokémon:", err);
    res.status(500).send("Database error: " + err.message);
  }
});

app.post("/login", (req, res) => {
    let sName = req.body.username;
    let sPassword = req.body.password;

    knex.select("username", "password", "level")
    .from('users')
    .whereILike("username", sName)
    .andWhere("password", sPassword)
    .then(users => {

      if (users.length > 0) {
        const user = users[0];  // Get the actual row from DB

        req.session.isLoggedIn = true;
        req.session.username = user.username;
        req.session.level = user.level; 

        console.log("Logged in:", user.username, "Level:", user.level);

        res.render("index");
      } else {
        res.render("login", { error_message: "Invalid login" });
      }
    })
    .catch(err => {
      console.error("Login error:", err);
      res.render("login", { error_message: "Invalid login" });
    });

});

app.get("/logout", (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error("Logout error:", err);
    }
    res.redirect("/"); // goes back to login
  });
});

app.get("/missionaries", (req, res) => {
    // Check if user is logged in
    if (req.session.isLoggedIn) {
        knex.select().from("missionary").orderBy("id", "asc")
            .then(m => {
                console.log(`Successfully retrieved ${m.length} users from database`);
                res.render("missionaryDisplay", {missionaryList: m, userLevel: req.session.level}); // chapter 25
            })
            .catch((err) => {
                console.error("Database query error:", err.message);
                res.render("missionaryDisplay", {
                    missionaryList: [],
                    userLevel: req.session.level,
                    error_message: `Database error: ${err.message}. Please check if the 'users' table exists.`
                });
            });
    }
    else {
        res.render("login", { error_message: "" });
    }
});

app.get("/addMissionary", (req, res) => {
    res.render("addMissionaries")
})

app.post("/addMissionary", async (req, res) => {
  const { title, lastName, mission } = req.body;

  try {
    await knex("missionary").insert({ title, lastName, mission });
    console.log(`✅ ${title} ${lastName} added successfully`);
    res.redirect("/missionaries"); // return to home page
  } catch (err) {
    console.error("Error adding user:", err);
    res.status(500).send("Database error: " + err.message);
  }
});

app.get("/editMissionary", (req, res) => {
    const userId = req.query.id;  // GET → query string

    knex("missionary")
        .where({ id: userId })
        .first()
        .then(missionary => {
            if (!missionary) {
                return res.status(404).send("User not found");
            }
            res.render("editMissionary", { missionary, error_message: "" });
        })
        .catch(err => {
            console.error(err);
            res.status(500).send("Database error loading user");
        });
});

app.post("/editMissionary", (req, res) => {
    const userId = req.body.id;
    const { title, lastName, mission} = req.body;
    if (!title || !lastName) {
        return knex("users")
            .where({ id: userId })
            .first()
            .then((user) => {
                if (!user) {
                    return res.status(404).render("missionaryDisplay", {
                        users: [],
                        error_message: "User not found."
                    });
                }
                res.status(400).render("editUser", {
                    user,
                    error_message: "Username and password are required."
                });
            })
            .catch((err) => {
                console.error("Error fetching user:", err.message);
                res.status(500).render("missionaryDisplay", {
                    users: [],
                    error_message: "Unable to load user for editing."
                });
            });
    }
    const updatedUser = {
        title,
        lastName,
        mission
    };
    knex("missionary")
        .where({ id: userId })
        .update(updatedUser)
        .then((rowsUpdated) => {
            if (rowsUpdated === 0) {
                return res.status(404).render("missionaryDisplay", {
                    users: [],
                    error_message: "User not found."
                });
            }
            res.redirect("/missionaries");
        })
        .catch((err) => {
            console.error("Error updating user:", err.message);
            knex("missionary")
                .where({ id: userId })
                .first()
                .then((user) => {
                    if (!user) {
                        return res.status(404).render("missionaryDisplay", {
                            users: [],
                            error_message: "User not found."
                        });
                    }
                    res.status(500).render("editMissionary", {
                        user,
                        error_message: "Unable to update user. Please try again."
                    });
                })
                .catch((fetchErr) => {
                    console.error("Error fetching user after update failure:", fetchErr.message);
                    res.status(500).render("missionaryDisplay", {
                        users: [],
                        error_message: "Unable to update user."
                    });
                });
        });
});

app.post("/searchMissionary", async (req, res) => {
const searchName = req.body.missionaryName?.trim();
  try {
    // Look in table "pokemon".
    // Get only the description and base_total columns.
    // whereILike("description", searchName):
    const result = await knex("missionary")
      .select("id", "title", "lastName", "mission")
      .whereILike("lastName", searchName); // case-insensitive match

    if (result.length === 0) {
      res.render("displaysearchedMissionary", { missionary: null, notFound: searchName });
    } else {
      res.render("displaysearchedMissionary", { missionary: result[0], notFound: null }); // I set notFound to null since we don’t need an error message.
    }
  } catch (err) {
    console.error("Error searching Pokémon:", err);
    res.status(500).send("Database error: " + err.message);
  }
});

app.get("/displayHobbies", (req, res) => {
    const missionaryID = req.query.id;
    // knex returns data as an array
    knex("missionary")
        .where({ id: missionaryID })
        .first()
        // user holds the result of the query 
        .then((user) => {
            knex("hobbies")
                .where({ user_id: missionaryID })
                .orderBy("id")
                .then((hobbies) => {
                    res.render("displayHobbies", {
                        user,
                        hobbies,
                        error_message: "",
                        success_message: ""
                    });
                })
            });
});

app.get("/addHobbies/:id", (req, res) => {
    const userId = req.params.id;

    knex("missionary")
        .where({ id: userId })
        .first()
        .then((user) => {
            if (!user) {
                return res.status(404).render("missionaryDisplay", {
                    users: [],
                    error_message: "User not found."
                });
            }
            res.render("addHobbies", {
                user,
                error_message: ""
            });
        })
        .catch((err) => {
            console.error("Error loading user:", err.message);
            res.status(500).render("missionaryDisplay", {
                users: [],
                error_message: "Unable to load user."
            });
        });
});

app.post("/addHobbies/:id", (req, res) => {
    const userId = req.params.id;
    const hobby_description = (req.body.hobby_description || "").trim();
    const date_learned = req.body.date_learned;

    if (!hobby_description || !date_learned) {
        return knex("missionary")
            .where({ id: userId })
            .first()
            .then((user) => {
                if (!user) {
                    return res.status(404).render("missionaryDisplay", {
                        users: [],
                        error_message: "User not found."
                    });
                }
                res.status(400).render("addHobbies", {
                    user,
                    error_message: "Hobby description and date learned are required."
                });
            })
            .catch((err) => {
                console.error("Error validating hobby:", err.message);
                res.status(500).render("missionaryDisplay", {
                    users: [],
                    error_message: "Unable to add hobby."
                });
            });
    }

    knex("hobbies")
        .insert({ user_id: userId, hobby_description, date_learned })
        .then(() => {
            res.redirect(`/displayHobbies?id=${userId}`);   // <--- FIX
        })
        .catch((err) => {
            console.error("Error inserting hobby:", err.message);
            knex("missionary")
                .where({ id: userId })
                .first()
                .then((user) => {
                    if (!user) {
                        return res.status(404).render("missionaryDisplay", {
                            users: [],
                            error_message: "User not found."
                        });
                    }
                    res.status(500).render("addHobbies", {
                        user,
                        error_message: "Unable to add hobby. Please try again."
                    });
                })
                .catch((userErr) => {
                    console.error("Error fetching user after hobby insert failure:", userErr.message);
                    res.status(500).render("missionaryDisplay", {
                        users: [],
                        error_message: "Unable to add hobby."
                    });
                });
        });
});


app.post("/hobbies/:userId/delete/:hobbyId", (req, res) => {
    const { userId, hobbyId } = req.params;
    knex("hobbies")
        .where({ id: hobbyId, user_id: userId })
        .del()
        .then(() => {
            res.redirect(`/displayHobbies?id=${userId}`);
        })
});

app.post("/deleteMissionary", async (req, res) => {

  if (!req.session.isLoggedIn || req.session.level !== "T") {
    return res.status(403).send("Not authorized");
  }

// update this every change
  const userId = req.body.id;
  const userName = req.body.lastName

  try {
    await knex("missionary").where("id", userId).del();
    console.log(`🔥 Deleted ${userName} | ID: ${userId}`);
    res.redirect("/missionaries");
  } catch (err) {
    console.log(err);
    res.status(500).send("Error deleting user");
  }
});


// Start the server
app.listen(port, () => {
  console.log(`✅ Server running on http://localhost:${port}`);
});