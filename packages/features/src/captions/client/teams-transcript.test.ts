import { expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";
import { enterBrowser } from "@app/features/shared/client/test-browser";
import { parseTeamsFile, readVtt, readWord } from "@app/features/captions/client/teams-transcript";

test("Teams WebVTT preserves speaker changes, offsets, multiline speech and overlapping cues", () => {
  const text = `WEBVTT

NOTE Transcription

9c51/0
00:00:01.020 --> 00:00:05.250 align:start
<v Dana>Costs &amp; risks
for <b>Friday</b>.</v>

00:00:04.700 --> 00:00:07.100
<v Raj>Agreed.</v>`;
  expect(readVtt("\ufeff" + text.replaceAll("\n", "\r\n"))).toEqual([
    { speaker: "Dana", start: 1020, end: 5250, text: "Costs & risks for Friday." },
    { speaker: "Raj", start: 4700, end: 7100, text: "Agreed." },
  ]);
  expect(() => readVtt(text.replace("00:00:04.700", "invalid"))).toThrow("timestamp");
});

test("Word transcript extracts timed turns but not metadata or other ZIP entries", () => {
  const leave = enterBrowser();
  try {
    const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>
      <w:p><w:r><w:t>Meeting transcript</w:t></w:r></w:p>
      <w:p><w:r><w:t>Sam started transcription</w:t></w:r></w:p>
      <w:p><w:r><w:t>Sam</w:t><w:tab/><w:t>0:03</w:t><w:br/><w:t>Let's </w:t></w:r><w:r><w:t>go.</w:t></w:r></w:p>
      <w:p><w:r><w:t>Dana   1:03:05</w:t></w:r></w:p>
      <w:p><w:r><w:t>Yes &amp; no.</w:t></w:r></w:p>
      <w:p><w:r><w:t>Sam stopped transcription</w:t></w:r></w:p>
    </w:body></w:document>`;
    expect(
      readWord(
        zipSync({ "word/header1.xml": strToU8("ignored"), "word/document.xml": strToU8(xml) }),
      ),
    ).toEqual([
      { speaker: "Sam", text: "Let's go.", start: 3000, end: 3785000 },
      { speaker: "Dana", text: "Yes & no.", start: 3785000, end: 3785000 },
    ]);
  } finally {
    leave();
  }
});

test("an empty export cannot create a workspace item", async () => {
  await expect(parseTeamsFile(new File(["WEBVTT\n\n"], "empty.vtt"))).rejects.toThrow(
    "No timestamped speech",
  );
});
