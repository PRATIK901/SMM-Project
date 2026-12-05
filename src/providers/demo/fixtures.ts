/**
 * Made-up names and texts for demo data. The brand, people and places are
 * fictional; links use example.com (reserved, RFC 2606).
 */
import type { Network } from "@/generated/prisma/enums";

export const DEMO_BRANDS = [
  { name: "Lumen & Co", handle: "lumenandco", app: "Lumen Planner" },
  {
    name: "Northwind Coffee",
    handle: "northwindcoffee",
    app: "Northwind Rewards",
  },
  { name: "Harbor Bikes", handle: "harborbikes", app: "Harbor Ride" },
  { name: "Juniper Studio", handle: "juniperstudio", app: "Juniper Notes" },
  { name: "Atlas Outdoors", handle: "atlasoutdoors", app: "Atlas Trails" },
] as const;

export type DemoBrand = (typeof DEMO_BRANDS)[number];

/** How a demo profile is named on each network. */
export function demoProfileName(network: Network, brand: DemoBrand): string {
  switch (network) {
    case "APPLE_APPSTORE":
    case "GOOGLE_PLAYSTORE":
      return brand.app;
    case "GOOGLE_MY_BUSINESS":
      return `${brand.name} – Downtown`;
    case "LINKEDIN":
      return `${brand.name} (Company)`;
    case "WHATSAPP":
      return `${brand.name} Support`;
    default:
      return brand.name;
  }
}

export const DEMO_ADDRESSES = [
  "12 Market Street, Springfield, 01101",
  "450 Lake Avenue, Riverton, 82501",
  "88 Hill Road, Fairview, 37062",
] as const;

export const FIRST_NAMES = [
  "Ava",
  "Liam",
  "Maya",
  "Noah",
  "Priya",
  "Lucas",
  "Zara",
  "Ethan",
  "Sofia",
  "Arjun",
  "Chloe",
  "Mateo",
  "Hana",
  "Omar",
  "Isla",
  "Kenji",
  "Leah",
  "Ravi",
] as const;

export const LAST_NAMES = [
  "Patel",
  "Garcia",
  "Chen",
  "Okafor",
  "Silva",
  "Novak",
  "Haddad",
  "Kim",
  "Rossi",
  "Mehta",
  "Larsen",
  "Tanaka",
  "Dubois",
  "Singh",
  "Moreau",
  "Ali",
] as const;

export const POST_TEXTS = [
  "Fresh drop this week: meet our autumn collection. Which one is your favourite?",
  "Behind the scenes with the team that makes it all happen.",
  "Big thanks to everyone who joined our community meetup on Saturday!",
  "Three tips to get more out of your mornings, from our product team.",
  "We just opened a new location. Come say hi and grab a welcome treat.",
  "Customer story: how one small studio doubled its weekly bookings.",
  "Poll time! What should we build next?",
  "Our weekend sale starts now. Everything 20% off until Sunday night.",
  "Tutorial: setting up your account in under two minutes.",
  "We're hiring! Join a friendly team that loves what it does.",
  "Sneak peek at something new we've been working on all summer.",
  "Today we're celebrating five years together. Thank you!",
] as const;

export const POST_TITLES = [
  "Autumn collection is here",
  "Five years together",
  "Getting started in two minutes",
  "Meet the team",
  "What's new this month",
] as const;

export const HASHTAGS = [
  "newarrivals",
  "smallbusiness",
  "community",
  "behindthescenes",
  "tips",
  "weekendsale",
  "hiring",
  "thankyou",
  "sneakpeek",
  "tutorial",
] as const;

export const COMMENT_TEXTS = [
  "Love this! When will it be back in stock?",
  "Is this available in other colours?",
  "Great post, thanks for sharing.",
  "I ordered last week and it still hasn't arrived.",
  "Do you ship internationally?",
  "This is exactly what I needed today.",
  "Can you share the price?",
  "Not happy with the latest update, honestly.",
] as const;

export const DM_TEXTS = [
  "Hi! My order number is 48213 and I haven't received a shipping update.",
  "Hello, do you offer student discounts?",
  "I was charged twice for the same order, can you help?",
  "Can I change the delivery address on my order?",
  "Hi there, are you open on public holidays?",
  "Thanks for the quick help yesterday!",
  "Is there a way to cancel my subscription?",
] as const;

export const MENTION_TEXTS = [
  "Just picked up my new favourite from @{handle} and I'm obsessed.",
  "Shout-out to @{handle} for the amazing customer service today.",
  "Anyone else having trouble logging in to @{handle}?",
  "Weekend vibes with @{handle} ☕",
  "Thinking of trying @{handle}, any recommendations?",
] as const;

export const REVIEW_TEXTS: readonly { stars: number; text: string }[] = [
  { stars: 5, text: "Absolutely love it. Fast, simple and reliable." },
  {
    stars: 5,
    text: "Best experience I've had in a long time. Highly recommend.",
  },
  {
    stars: 4,
    text: "Really good overall, a few small things could be better.",
  },
  { stars: 4, text: "Friendly staff and great quality." },
  { stars: 3, text: "It's okay. Does the job but nothing special." },
  { stars: 2, text: "Had issues after the last update. Please fix syncing." },
  { stars: 1, text: "Waited 40 minutes and nobody helped. Disappointed." },
];

export const REPLY_TEXTS = [
  "Thanks so much for reaching out! We've sent you a direct message.",
  "Sorry about that, {name}. Our team is looking into it right now.",
  "Thank you for the kind words, {name}! We really appreciate it.",
  "Great question! It's available in three colours on our website.",
  "Thanks for your review. We'd love to hear more so we can improve.",
] as const;

export const ALERT_TEXTS = ["{name} followed you."] as const;

export const PINTEREST_BOARDS = [
  "Autumn Inspiration",
  "Home & Studio",
  "Recipes We Love",
  "Weekend Projects",
] as const;

export const LANGUAGES = [
  "en",
  "en",
  "en",
  "en",
  "en",
  "es",
  "fr",
  "de",
  "pt",
  "hi",
] as const;
