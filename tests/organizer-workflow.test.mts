import assert from "node:assert/strict";
import test from "node:test";
import {
  eventPhase,
  organizerLinks,
  organizerWorkflow,
} from "../lib/organizer-workflow.ts";

const event = {
  starts: 100,
  ends: 200,
  paused: false,
  items: [
    {
      title: "Real item",
      description: "Supplied description",
      image: "/actual.jpg",
    },
  ],
  fulfillmentPolicy: {
    pickupEnabled: true,
    pickupAddress: "Event desk",
    shippingEnabled: false,
  },
};
const organization = { name: "Nonprofit", mission: "Our mission" };

test("event phases prioritize invalid dates, closure and schedule over pause", () => {
  assert.equal(eventPhase(event, 50), "Scheduled");
  assert.equal(eventPhase({ ...event, paused: true }, 50), "Scheduled");
  assert.equal(eventPhase(event, 100), "Open");
  assert.equal(eventPhase({ ...event, paused: true }, 150), "Paused");
  assert.equal(eventPhase(event, 200), "Closed");
  assert.equal(eventPhase({ ...event, ends: 99 }, 50), "Needs dates");
  assert.equal(eventPhase({ ...event, starts: NaN }, 50), "Needs dates");
});
test("workflow never treats draft inventory or a test payment connection as live setup", () => {
  const result = organizerWorkflow(
    { ...event, items: [{ isPublished: false }] },
    organization,
    { status: "ready", livemode: false },
    "auction-one",
    "nonprofit-one",
    50,
  );
  assert.equal(
    result.checks.find((row) => row.id === "items")?.complete,
    false,
  );
  assert.equal(
    result.checks.find((row) => row.id === "payments")?.complete,
    false,
  );
  assert.match(
    result.checks.find((row) => row.id === "payments")?.detail || "",
    /test mode/,
  );
  assert.equal(result.next.title, "Bidder-visible items");
});
test("workflow identifies missing catalogue details and physical event venue requirements", () => {
  const result = organizerWorkflow(
    { ...event, eventType: "hybrid", items: [{ title: "Only a title" }] },
    organization,
    null,
    "a",
    "n",
    50,
  );
  assert.equal(
    result.checks.find((row) => row.id === "schedule")?.complete,
    false,
  );
  assert.equal(
    result.checks.find((row) => row.id === "items")?.complete,
    false,
  );
  assert.match(
    result.checks.find((row) => row.id === "items")?.detail || "",
    /1 visible item needs/,
  );
  assert.equal(
    organizerWorkflow(
      {
        ...event,
        eventType: "live",
        eventStartsAt: 150,
        venueName: "Hall",
        venueAddress: "Address",
      },
      organization,
      null,
      "a",
      "n",
      50,
    ).checks.find((row) => row.id === "schedule")?.complete,
    true,
  );
});
test("closed event routes next action to settlement and pickup needs an address", () => {
  const result = organizerWorkflow(
    {
      ...event,
      fulfillmentPolicy: {
        pickupEnabled: true,
        pickupAddress: "",
        shippingEnabled: false,
      },
    },
    organization,
    null,
    "auction-one",
    "nonprofit-one",
    250,
  );
  assert.equal(result.next.href, "/admin/settlement?auction=auction-one");
  assert.equal(
    result.checks.find((row) => row.id === "fulfillment")?.complete,
    false,
  );
});
test("organizer navigation preserves and encodes the selected event", () => {
  const links = organizerLinks("auction &two", "org/one");
  assert.equal(links.items, "/?view=Manage%20items&auction=auction%20%26two");
  assert.equal(links.settings, "/?view=Settings&auction=auction%20%26two");
  assert.equal(
    links.organization,
    "/?view=Nonprofit%20page&auction=auction%20%26two",
  );
  assert.match(
    links.tickets,
    /organization=org%2Fone&auction=auction%20%26two/,
  );
});

test('complete setup offers a preview of the selected event without implying publication',()=>{
 const result=organizerWorkflow(event,organization,{status:'ready',livemode:true},'auction-one','nonprofit-one',50);
 assert.equal(result.completed,5);
 assert.equal(result.next.href,'/?auction=auction-one');
 assert.equal(result.phase,'Scheduled');
});
