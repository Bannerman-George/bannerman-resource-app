// import "dotenv/config";
// import { config } from "dotenv";
// import { eq } from "drizzle-orm";
// import { db } from "./index";
// import { users } from "./schema";
// import { hashPassword } from "../lib/auth";

// config({ path: ".env.local" });

// async function seed() {
//   const username = (process.env.BOOTSTRAP_ADMIN_USERNAME || "admin").trim();
//   const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

//   if (!password) {
//     throw new Error("BOOTSTRAP_ADMIN_PASSWORD is missing in .env.local.");
//   }

//   const passwordHash = await hashPassword(password);

//   const [existing] = await db
//     .select({ id: users.id })
//     .from(users)
//     .where(eq(users.username, username))
//     .limit(1);

//   if (existing) {
//     await db
//       .update(users)
//       .set({
//         passwordHash,
//         role: "ADMIN",
//         accountStatus: "ACTIVE",
//       })
//       .where(eq(users.id, existing.id));
//     console.log(`Updated existing admin user: ${username}`);
//   } else {
//     await db.insert(users).values({
//       username,
//       passwordHash,
//       role: "ADMIN",
//       accountStatus: "ACTIVE",
//     });
//     console.log(`Created admin user: ${username}`);
//   }

//   process.exit(0);
// }

// seed().catch((err) => {
//   console.error("Seed failed:", err);
//   process.exit(1);
// });

import { config } from "dotenv";
config({ path: ".env.local", override: true });

import { eq } from "drizzle-orm";
import { hashPassword } from "../lib/auth";

async function seed() {
  const { db } = await import("./index");
  const { users } = await import("./schema");

  const username = (process.env.BOOTSTRAP_ADMIN_USERNAME || "admin").trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!password) {
    throw new Error("BOOTSTRAP_ADMIN_PASSWORD is missing in .env.local.");
  }

  const passwordHash = await hashPassword(password);

  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);

  if (existing) {
    await db
      .update(users)
      .set({
        passwordHash,
        role: "ADMIN",
        accountStatus: "ACTIVE",
      })
      .where(eq(users.id, existing.id));
    console.log(`Updated existing admin user: ${username}`);
  } else {
    await db.insert(users).values({
      username,
      passwordHash,
      role: "ADMIN",
      accountStatus: "ACTIVE",
    });
    console.log(`Created admin user: ${username}`);
  }

  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});