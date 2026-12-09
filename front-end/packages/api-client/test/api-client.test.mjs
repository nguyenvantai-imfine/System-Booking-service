import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const sourcePath = new URL("../src/index.ts", import.meta.url);
const source = readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});

function createRequest(
  getAuthToken,
  response = {
    ok: true,
    status: 200,
    json: async () => ({ items: [], total: 0, page: 1, page_size: 20, total_pages: 0 }),
  },
  operation = (client) => client.getHotels(),
) {
  let authorization;
  let requestUrl;
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    URLSearchParams,
    require: (specifier) => {
      if (specifier === "@repo/types") return {};
      throw new Error(`Unexpected runtime dependency: ${specifier}`);
    },
    fetch: async (url, options) => {
      requestUrl = url;
      authorization = options.headers.Authorization;
      return response;
    },
  };

  vm.runInNewContext(outputText, sandbox, { filename: "api-client.js" });
  const client = module.exports.createApiClient({
    baseUrl: "http://localhost:8080/api/v1",
    getAuthToken,
  });

  return {
    request: operation(client),
    getAuthorization: () => authorization,
    getUrl: () => requestUrl,
  };
}

test("does not send a fabricated Authorization header without a token provider", async () => {
  const request = createRequest(undefined);
  await request.request;
  assert.equal(request.getAuthorization(), undefined);
});

test("does not send an Authorization header when the token provider is empty", async () => {
  const request = createRequest(() => null);
  await request.request;
  assert.equal(request.getAuthorization(), undefined);
});

test("sends a bearer header when a JWT is available", async () => {
  const request = createRequest(() => "valid-jwt-token");
  await request.request;
  assert.equal(request.getAuthorization(), "Bearer valid-jwt-token");
});

test("reports a useful API error when the gateway returns plain text", async () => {
  const request = createRequest(undefined, {
    ok: false,
    status: 502,
    text: async () => "upstream unavailable",
  });
  await assert.rejects(
    request.request,
    (error) => {
      assert.equal(error.name, "ApiError");
      assert.equal(error.statusCode, 502);
      assert.equal(error.message, "upstream unavailable");
      return true;
    },
  );
});

test("sends the Booking API's id_khach_san hotel filter", async () => {
  const request = createRequest(
    undefined,
    undefined,
    (client) => client.getBookings({ hotel_id: 42 }),
  );
  await request.request;
  const url = new URL(request.getUrl());
  assert.equal(url.searchParams.get("id_khach_san"), "42");
  assert.equal(url.searchParams.has("hotel_id"), false);
});

test("keeps the Room API's hotel_id filter", async () => {
  const request = createRequest(
    undefined,
    undefined,
    (client) => client.getRooms({ hotel_id: 42 }),
  );
  await request.request;
  const url = new URL(request.getUrl());
  assert.equal(url.searchParams.get("hotel_id"), "42");
  assert.equal(url.searchParams.has("id_khach_san"), false);
});

test("does not send an unsupported cancellation reason query", async () => {
  const request = createRequest(
    undefined,
    undefined,
    (client) => client.cancelBooking(42),
  );
  await request.request;
  const url = new URL(request.getUrl());
  assert.equal(url.pathname, "/api/v1/bookings/42/cancel");
  assert.equal(url.searchParams.has("reason"), false);
});

test("calls /hotels/my-hotels with pagination for partner hotel listing", async () => {
  const request = createRequest(
    () => "partner-jwt",
    undefined,
    (client) => client.getMyHotels({ page: 1, page_size: 50 }),
  );
  await request.request;
  const url = new URL(request.getUrl());
  assert.equal(url.pathname, "/api/v1/hotels/my-hotels");
  assert.equal(url.searchParams.get("page"), "1");
  assert.equal(url.searchParams.get("page_size"), "50");
  assert.equal(request.getAuthorization(), "Bearer partner-jwt");
});

test("refreshes access token once on 401 and retries original request", async () => {
  let calls = [];
  let refreshed = null;
  let unauthorizedCalled = false;
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    URLSearchParams,
    require: (specifier) => {
      if (specifier === "@repo/types") return {};
      throw new Error(`Unexpected runtime dependency: ${specifier}`);
    },
    fetch: async (url, options) => {
      calls.push({ url, auth: options.headers?.Authorization });
      if (url.endsWith("/auth/refresh")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_token: "fresh-access-jwt",
            refresh_token: "fresh-refresh-jwt",
            token_type: "bearer",
          }),
        };
      }
      if (options.headers?.Authorization === "Bearer expired-jwt") {
        return { ok: false, status: 401, text: async () => '{"detail":"Token expired"}' };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ id_tai_khoan: 1, ten_dang_nhap: "customer1" }),
      };
    },
  };

  vm.runInNewContext(outputText, sandbox, { filename: "api-client.js" });
  const client = module.exports.createApiClient({
    baseUrl: "http://localhost:8080/api/v1",
    getAuthToken: () => "expired-jwt",
    getRefreshToken: () => "valid-refresh-jwt",
    onTokensRefreshed: (tokens) => {
      refreshed = tokens;
    },
    onUnauthorized: () => {
      unauthorizedCalled = true;
    },
  });

  const me = await client.getMe();
  assert.equal(me.id_tai_khoan, 1);
  assert.equal(refreshed.access_token, "fresh-access-jwt");
  assert.equal(unauthorizedCalled, false);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].auth, "Bearer fresh-access-jwt");
});

test("invokes onUnauthorized when 401 refresh fails", async () => {
  let unauthorizedCalled = false;
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    URLSearchParams,
    require: (specifier) => {
      if (specifier === "@repo/types") return {};
      throw new Error(`Unexpected runtime dependency: ${specifier}`);
    },
    fetch: async (url) => {
      if (url.endsWith("/auth/refresh")) {
        return { ok: false, status: 401, text: async () => '{"detail":"Invalid refresh"}' };
      }
      return { ok: false, status: 401, text: async () => '{"detail":"Unauthorized"}' };
    },
  };

  vm.runInNewContext(outputText, sandbox, { filename: "api-client.js" });
  const client = module.exports.createApiClient({
    baseUrl: "http://localhost:8080/api/v1",
    getAuthToken: () => "expired-jwt",
    getRefreshToken: () => "bad-refresh-jwt",
    onUnauthorized: () => {
      unauthorizedCalled = true;
    },
  });

  await assert.rejects(() => client.getMe(), (err) => err.statusCode === 401);
  assert.equal(unauthorizedCalled, true);
});

test("calls refundPayment and updateBookingStatus with expected routes and payloads", async () => {
  const refundReq = createRequest(
    () => "admin-jwt",
    undefined,
    (client) => client.refundPayment(99, "Admin refund"),
  );
  await refundReq.request;
  assert.equal(new URL(refundReq.getUrl()).pathname, "/api/v1/payments/99/refund");

  const statusReq = createRequest(
    () => "admin-jwt",
    undefined,
    (client) => client.updateBookingStatus("BK-99", { trang_thai: "COMPLETED", ly_do: "Checked out" }),
  );
  await statusReq.request;
  assert.equal(new URL(statusReq.getUrl()).pathname, "/api/v1/bookings/BK-99/status");
});

test("uploads avatar and hotel image with FormData and resolves gateway URL", async () => {
  const calls = [];
  const module = { exports: {} };
  const sandbox = {
    module,
    exports: module.exports,
    URLSearchParams,
    FormData,
    Blob,
    require: (specifier) => {
      if (specifier === "@repo/types") return {};
      throw new Error(`Unexpected runtime dependency: ${specifier}`);
    },
    fetch: async (url, options) => {
      calls.push({ url, headers: options.headers, isFormData: options.body instanceof FormData });
      if (url.endsWith("/users/me/avatar/upload")) {
        return { ok: true, status: 200, json: async () => ({ url: "/api/v1/users/uploads/avatars/a.png" }) };
      }
      return { ok: true, status: 200, json: async () => ({ url: "/api/v1/hotels/uploads/b.jpg" }) };
    },
  };

  vm.runInNewContext(outputText, sandbox, { filename: "api-client.js" });
  const client = module.exports.createApiClient({
    gatewayUrl: "http://localhost:18080/api/v1",
    getAuthToken: () => "jwt-123",
  });

  const avatarRes = await client.uploadMyAvatar(new Blob(["x"], { type: "image/png" }));
  assert.equal(avatarRes.url, "http://localhost:18080/api/v1/users/uploads/avatars/a.png");
  assert.equal(calls[0].isFormData, true);
  assert.equal(calls[0].headers["Content-Type"], undefined);

  const hotelRes = await client.uploadHotelImage(new Blob(["y"], { type: "image/jpeg" }));
  assert.equal(hotelRes.url, "http://localhost:18080/api/v1/hotels/uploads/b.jpg");
  assert.equal(calls[1].isFormData, true);
  assert.equal(calls[1].headers["Content-Type"], undefined);
});
