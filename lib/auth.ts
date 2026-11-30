import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma),
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email", placeholder: "email@example.com" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials.password) {
          throw new Error("Please enter both email and password");
        }

        // Find the user by email, ignoring capitalization. An exact match wins, in
        // case accounts made before emails were lowercased differ only by case.
        const email = credentials.email.trim();
        const user =
          (await prisma.user.findUnique({ where: { email } })) ??
          (await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } }));

        // If no user or no hashed password, return null
        if (!user || !user.hashedPassword) {
          throw new Error("Invalid email or password");
        }

        // Check if the password matches
        const passwordMatch = await bcrypt.compare(
          credentials.password,
          user.hashedPassword
        );

        // If the password doesn't match, return null
        if (!passwordMatch) {
          throw new Error("Invalid email or password");
        }

        // Return the user without the hashed password
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        };
      }
    })
  ],
  pages: {
    signIn: '/auth/signin',
    error: '/auth/signin',
  },
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.sub as string;
      }
      return session;
    },
  },
};