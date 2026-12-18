"use strict";

const { expect } = require("chai");
const fs = require("fs");
const path = require("path");
const JSZip = require("jszip");
const request = require("supertest");
const { app, accessToken, FILES_DIR, SETTINGS_DIR } = require("./setup");
const {
  createEmptyFile,
  applyPageSizeToDocx,
  getUserPrefs,
  saveUserPrefs,
  normalizePageSize,
  sanitizeUsername,
} = require("../helpers/files");

describe("Document defaults and format support", () => {
  describe("page size helpers", () => {
    it("normalizes page size with A4 default", () => {
      expect(normalizePageSize()).to.equal("A4");
      expect(normalizePageSize("A4")).to.equal("A4");
      expect(normalizePageSize("letter")).to.equal("Letter");
      expect(normalizePageSize("Letter")).to.equal("Letter");
      expect(normalizePageSize("unknown")).to.equal("A4");
    });

    it("saves and reads per-user page size preference", () => {
      const username = "pref-user";
      const saved = saveUserPrefs(SETTINGS_DIR, username, { pageSize: "Letter" });
      expect(saved.pageSize).to.equal("Letter");

      const loaded = getUserPrefs(SETTINGS_DIR, username);
      expect(loaded.pageSize).to.equal("Letter");

      const def = getUserPrefs(SETTINGS_DIR, "missing-user");
      expect(def.pageSize).to.equal("A4");
    });

    it("applies A4 and Letter page sizes to docx", async () => {
      const src = path.join(__dirname, "..", "templates", "document.docx");
      const a4Path = path.join(FILES_DIR, "pagesize-a4.docx");
      const letterPath = path.join(FILES_DIR, "pagesize-letter.docx");
      fs.copyFileSync(src, a4Path);
      fs.copyFileSync(src, letterPath);

      await applyPageSizeToDocx(a4Path, "A4");
      await applyPageSizeToDocx(letterPath, "Letter");

      const a4Xml = await (await JSZip.loadAsync(fs.readFileSync(a4Path))).file("word/document.xml").async("string");
      const letterXml = await (await JSZip.loadAsync(fs.readFileSync(letterPath))).file("word/document.xml").async("string");

      expect(a4Xml).to.include('<w:pgSz w:w="11906" w:h="16838"/>');
      expect(letterXml).to.include('<w:pgSz w:w="12240" w:h="15840"/>');
    });

    it("creates new docx with A4 by default and respects Letter", async () => {
      const a4Path = path.join(FILES_DIR, "new-default-a4.docx");
      const letterPath = path.join(FILES_DIR, "new-letter.docx");

      await createEmptyFile(a4Path, "docx", "Tester");
      await createEmptyFile(letterPath, "docx", "Tester", { pageSize: "Letter" });

      const a4Xml = await (await JSZip.loadAsync(fs.readFileSync(a4Path))).file("word/document.xml").async("string");
      const letterXml = await (await JSZip.loadAsync(fs.readFileSync(letterPath))).file("word/document.xml").async("string");

      expect(a4Xml).to.include('<w:pgSz w:w="11906" w:h="16838"/>');
      expect(letterXml).to.include('<w:pgSz w:w="12240" w:h="15840"/>');
    });
  });

  describe("folder view formats", () => {
    it("lists common LibreOffice-compatible files but keeps create options limited", async () => {
      fs.writeFileSync(path.join(FILES_DIR, "sample.odt"), "dummy");
      fs.writeFileSync(path.join(FILES_DIR, "sample.txt"), "dummy");
      fs.writeFileSync(path.join(FILES_DIR, "sample.csv"), "dummy");

      const res = await request(app)
        .get("/")
        .set("Cookie", ["access_token=" + accessToken])
        .expect(200);

      expect(res.text).to.include("sample.odt");
      expect(res.text).to.include("sample.txt");
      expect(res.text).to.include("sample.csv");
      // create options remain limited
      expect(res.text).to.include('value="docx"');
      expect(res.text).to.include('value="xlsx"');
      expect(res.text).to.include('value="pptx"');
      expect(res.text).to.include('value="folder"');
      expect(res.text).to.not.include('value="odt"');
      expect(res.text).to.not.include('value="ods"');
    });

    it("preferences page shows page size selector defaulting to A4", async () => {
      // ensure no pref for this user
      const safeName = sanitizeUsername("Test User");
      const prefPath = path.join(SETTINGS_DIR, "userconfig", "prefs", `${safeName}.json`);
      if (fs.existsSync(prefPath)) fs.unlinkSync(prefPath);

      const res = await request(app)
        .get("/preferences")
        .set("Cookie", ["access_token=" + accessToken])
        .expect(200);

      expect(res.text).to.include("Default page size");
      expect(res.text).to.include('option value="A4" selected');
      expect(res.text).to.include('option value="Letter"');
    });
  });
});
