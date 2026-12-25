// @vitest-environment node
import { expect, test } from "vitest";
import { readProfileAddress } from "@/lib/find-profiles/profile-address";

test.each([
  ["https://www.instagram.com/Slow.Tram/?hl=en", "instagram", "slow.tram", "https://www.instagram.com/slow.tram"],
  ["http://instagram.com/slowtram", "instagram", "slowtram", "https://www.instagram.com/slowtram"],
  ["https://m.facebook.com/OliveYard/", "facebook", "oliveyard", "https://www.facebook.com/oliveyard"],
  ["https://de-de.facebook.com/olive-yard/about/", "facebook", "olive-yard", "https://www.facebook.com/olive-yard"],
  ["https://uk.linkedin.com/company/ninth-pier?trk=x", "linkedin", "ninth-pier", "https://www.linkedin.com/company/ninth-pier"],
])("a business page: %s", (address, network, handle, url) => {
  expect(readProfileAddress(address)).toEqual({ network, handle, url });
});

test.each([
  "https://www.instagram.com/",
  "https://www.instagram.com/p/ABC123/",
  "https://www.instagram.com/slowtram/p/ABC123/",
  "https://www.instagram.com/slowtram/reel/ABC123/",
  "https://www.instagram.com/reel/ABC123/",
  "https://www.instagram.com/explore/tags/streetwear/",
  "https://www.instagram.com/accounts/login/",
  "https://www.instagram.com/accounts",
  "https://www.facebook.com/groups/12345/",
  "https://www.facebook.com/events/12345/",
  "https://www.facebook.com/marketplace/item/1",
  "https://www.facebook.com/hashtag/streetwear",
  "https://www.facebook.com/oliveyard/posts/123",
  "https://www.facebook.com/profile.php?id=123",
  "https://www.facebook.com/people/Jordan-Sample/1000/",
  "https://www.facebook.com/100012345678",
  "https://www.facebook.com/login/",
  "https://business.facebook.com/oliveyard",
  "https://www.linkedin.com/in/jordan-sample",
  "https://www.linkedin.com/jobs/view/123",
  "https://www.linkedin.com/company/ninth-pier/jobs",
  "https://www.linkedin.com/company/",
  "https://www.linkedin.com/ninth-pier",
  "https://instagram.com.evil.example/slowtram",
  "https://notinstagram.com/slowtram",
  "https://user:pass@instagram.com/slowtram",
  "javascript:alert(1)//instagram.com/slowtram",
  "nothing",
])("not a business page: %s", (address) => {
  expect(readProfileAddress(address)).toBeNull();
});
