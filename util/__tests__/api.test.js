import axios from "axios";
import { apiPost, ApiError } from "../api";

jest.mock("axios");
jest.mock("../../constants/config", () => ({ API_URL: "https://api.test" }));
jest.mock("../database", () => ({ getInstallId: jest.fn(async () => "install") }));

const fail = (extra) => Object.assign(new Error("boom"), extra);
const codeOf = async (err) => {
  axios.post.mockRejectedValueOnce(err);
  try {
    await apiPost("/import", {});
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    return e.code;
  }
  throw new Error("did not throw");
};

describe("apiPost error mapping", () => {
  beforeEach(() => {
    axios.post.mockReset();
    axios.isCancel.mockImplementation((e) => e?.code === "ERR_CANCELED");
  });

  it("keeps bad_request apart from a bad file", async () => {
    const err = fail({ response: { status: 400, data: { error: { code: "bad_request", message: "x" } } } });
    expect(await codeOf(err)).toBe("bad-request");
  });

  it("reports a timeout as a timeout, not as offline", async () => {
    expect(await codeOf(fail({ code: "ECONNABORTED" }))).toBe("timeout");
  });

  it("reports a missing response as offline", async () => {
    expect(await codeOf(fail({ code: "ERR_NETWORK" }))).toBe("network");
  });

  it("reports a cancelled request as cancelled", async () => {
    expect(await codeOf(fail({ code: "ERR_CANCELED" }))).toBe("cancelled");
  });

  it("passes the abort signal to axios", async () => {
    axios.post.mockResolvedValueOnce({ data: { ok: 1 } });
    const { signal } = new AbortController();
    await apiPost("/import", {}, { signal });
    expect(axios.post.mock.calls[0][2].signal).toBe(signal);
  });
});
