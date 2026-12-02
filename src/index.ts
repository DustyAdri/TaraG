import { serve } from "bun";
import index from "./index.html";
import { handlePlan } from "./planRoute";
import { login, logout, me, signup } from "./server/auth";
import {
  addContribution,
  createFund,
  deleteContribution,
  deleteFund,
  getFund,
  joinFund,
  kickMember,
  leaveFund,
  listFunds,
  setRole,
  updateFund,
} from "./server/funds";

const server = serve({
  idleTimeout: 120,
  routes: {
    // Serve the React app for every other path.
    "/*": index,

    "/api/plan": {
      POST: handlePlan,
    },

    "/api/auth/signup": { POST: signup },
    "/api/auth/login": { POST: login },
    "/api/auth/logout": { POST: logout },
    "/api/auth/me": { GET: me },

    "/api/funds": { GET: listFunds, POST: createFund },
    "/api/funds/join": { POST: joinFund },
    "/api/funds/:id": { GET: getFund, PATCH: updateFund, DELETE: deleteFund },
    "/api/funds/:id/leave": { POST: leaveFund },
    "/api/funds/:id/contributions": { POST: addContribution },
    "/api/funds/:id/contributions/:cid": { DELETE: deleteContribution },
    "/api/funds/:id/members/:uid": { PATCH: setRole, DELETE: kickMember },

    // Unknown API paths get a JSON 404 instead of the app's HTML.
    "/api/*": () => Response.json({ error: "Not found." }, { status: 404 }),
  },

  development: process.env.NODE_ENV !== "production" && {
    hmr: true,
    console: true,
  },
});

console.log(`🚀 Tara, G! running at ${server.url}`);
