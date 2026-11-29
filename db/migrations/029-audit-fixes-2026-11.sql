-- Audit fixes, November 2026.
-- Safe to re-run (idempotent, single transaction).
-- Deploy BEFORE stripping diagnostics/explanation from client sheets and BEFORE
-- deploying functions/_middleware.js (then run 030-drop-edge-rate-limit-bypass.sql after).

begin;

-- ============================================================================
-- 1. Server-side quiz diagnostics and explanations (Bug #1)
-- ============================================================================

alter table public.exhibit_quiz_keys
  add column if not exists diagnostics jsonb not null default '[]'::jsonb,
  add column if not exists explanation text not null default '';

insert into public.exhibit_quiz_keys (sitting, q_idx, correct_idx, correct_note, diagnostics, explanation) values
  (0, 0, 1, 'Correct! Preterism parks the chain in antiquity; Daniel 2 still requires successive kingdoms culminating in God''s eternal kingdom.', '["Misconception: Historicism is the continuous chain model this course defends — tracing history from Babylon through Rome and the divided kingdom to the Stone.","","Misconception: Futurism breaks the chain with an unwritten end-time gap, whereas the teacher in this scenario confines all fulfillment to antiquity.","Misconception: The teacher anchors fulfillments to concrete ancient dates (Antiochus IV and A.D. 70) — that is preterism, not timeless idealism."]'::jsonb, 'Ending the fulfillment in the second century B.C. or A.D. 70 is preterism. It breaks the unbroken chain Daniel describes, because Rome, the divided kingdoms, and the Stone all come after those dates.'),
  (0, 1, 3, 'Correct! Precedent in Torah and exile, then Daniel 9 tests the scale at the cross — 490 literal days fail, but 490 prophetic years fit precisely.', '["Misconception: 2 Peter 3:8 is the thousand-year day. 2 Peter 3:9 is longsuffering to us-ward. Neither verse is the Numbers 14:34 and Ezekiel 4:6 ruler.","Misconception: 490 literal days (scarcely 16 months) do not reach Messiah; the heptads represent days for years.","Misconception: Daniel 9:24–27 tests the year-day scale in the prophecy of the Messiah, and that test then opens Daniel 7:25 and Daniel 8:14.",""]'::jsonb, 'Numbers 14:34 and Ezekiel 4:6 set the day-for-a-year pattern. Daniel 9 checks that pattern against the prophecy of the Messiah: 490 days cannot reach Him, but 490 years can.'),
  (0, 2, 0, 'Correct! Futurism inserts a gap the text never prints; Daniel 2 runs gold to stone as one continuous chain.', '["","Misconception: Historicism rejects all chronological gaps, reading continuous succession from Neo-Babylon through divided Europe to the Second Coming.","Misconception: Preterism terminates fulfillment in the ancient past rather than positing an unwritten vast gap before an end-time tribulation.","Misconception: The proposed chart posits a literal future seven-year crisis, rather than allegorical idealism."]'::jsonb, 'Daniel 2:38–44 lists the kingdoms one after another, with no empty centuries. The seven-year week on this chart comes from later dispensationalism, a form of futurism. The gap is brought in from outside; it is not written in the text.'),
  (0, 3, 2, 'Correct! The chain begins with the sovereign Lord, not with Babylonian military supremacy or pagan propaganda.', '["Misconception: Scripture attributes Judah''s captivity directly to Yahweh''s disciplinary decree.","Misconception: Daniel 1:2 is theological conviction, not flattering diplomatic protocol. Daniel 1:1 names Nebuchadnezzar''s siege, and Daniel 1:2 names the Lord''s giving.","","Misconception: Daniel 4:17 (and 2:21) rather than Daniel 1:2 alone: the God of heaven actively rules over all kingdoms of men throughout history."]'::jsonb, 'Daniel 1:2 names the Lord''s giving. The same Lord who handed over the king will later allow the Messiah to be cut off, and will set up the Stone kingdom.'),
  (0, 4, 1, 'Correct! Sovereignty, the cross of Messiah, and the eternal Stone-King are the three Christological anchors of Daniel''s unbroken chain.', '["Misconception: Daniel''s prophetic line is not speculative geopolitics; every vision builds toward the cross, the high-priestly ministry, and Christ''s kingdom.","","Misconception: Luke 24:27 teaches that all prophets testified of Christ; Daniel 9:24–27 specifically dates Messiah''s sacrificial atonement.","Misconception: Daniel 2:44''s kingdom shall break in pieces and consume all these kingdoms; the stone is Daniel 2:34 and 2:45, rather than assimilating through human diplomacy."]'::jsonb, 'Luke 24:27 is the rule: all the Scriptures concern Christ. Daniel''s dates serve His cross and His kingdom.'),
  (1, 0, 2, 'Correct! Daniel distinguished secular skill from covenant defilement, mastering civil statecraft while refusing idolatrous worship and dietary compromise.', '["Misconception: Daniel willingly mastered Chaldean learning and served as a high civil counselor, without adopting the heathen elements. The wisdom of the Chaldeans was allied with idolatry and pagan practices.","Misconception: Daniel 1:8 shows Daniel purposed not to defile himself physically or spiritually through compromising actions.","","Misconception: Daniel 1 shows no strike and no resistance movement. He took the training, served the king, and stood before him (Daniel 1:5, 19). He refused only the food that would defile him (1:8), and he asked permission for that (1:8, 12)."]'::jsonb, 'Daniel 1:8 says he would not defile himself with the king''s food and wine. The chapter does not say exactly why. Two likely reasons are food offered to idols and food outside God''s law (1 Corinthians 10:18–21; Leviticus 11). Either way, the line fell at the table, not at language or a job.'),
  (1, 1, 0, 'Correct! Zeroim derives from zera (seed), echoing the original Genesis 1:29 diet to preserve moral, cognitive, and covenant clarity.', '["","Misconception: Daniel explicitly refused royal wine and requested water to drink alongside simple seed-bearing plant food (Dan 1:12).","Misconception: Zeroim is vegetable food from seeds; Daniel requested it precisely to avoid meats defiled by pagan altar consecrations.","Misconception: Zeroim is nourishing food (vegetables, grains, pulses), not visionary starvation or mystical ascetic deprivation."]'::jsonb, 'Zeroim (זֵרֹעִים) points back to the seed-bearing diet of Genesis 1:29, affirming God as Creator.'),
  (1, 2, 3, 'Correct! Belteshazzar carried a pagan theophoric stamp; Daniel''s true name and covenant identity remained anchored in the sovereign Judge.', '["Misconception: Ancient Near Eastern names carried deep religious affirmations; replacing theophoric Hebrew names with pagan gods was intentional identity assimilation.","Misconception: Daniel never surrendered his faith; his uncompromising refusal of the king''s meat proved his steadfast covenant loyalty.","Misconception: Heaven continued to address him as Daniel throughout the prophetic visions (Daniel 9:22, 10:11).",""]'::jsonb, 'Babylon tried to put the name of a pagan god over Daniel''s own name, which means "God is my Judge." That is why the renaming was more than a nickname.'),
  (1, 3, 1, 'Correct! God gave knowledge and skill; the test demonstrated that covenant loyalty to the Creator produces superior clarity without moral compromise.', '["Misconception: The text explicitly credits God as the giver of knowledge and wisdom (Dan 1:17), not nutritional determinism or magic.","","Misconception: The four youths excelled in the learning and the tongue of the Chaldeans and the skills and sciences of the Chaldeans, demonstrating that scholarship and consecration harmonize under God.","Misconception: Daniel 1:17 explicitly states ''God gave them knowledge and skill''; human education alone cannot confer God-given spiritual wisdom."]'::jsonb, 'Daniel 1:17–20 credits God, then records that they stood ten times better before the king. Skill and holiness are not enemies.'),
  (1, 4, 0, 'Correct! Daniel''s purpose is a prophetic shadow; Christ''s sinless obedience in the wilderness is the substance that redeems and empowers us.', '["","Misconception: Daniel''s steadfastness points to human need of grace; willpower cannot atone for sin without Christ''s righteous life and sacrifice.","Misconception: Hebrews 4:15 affirms Christ was tempted in all points as we are, yet without sin; Daniel experienced genuine pressure at court.","Misconception: Daniel 1 is more than a record of old food rules. Daniel''s refusal of the king''s table is a small picture of Christ, who refused Satan''s bread and lived by every word of God (Matthew 4:4). The stand is the lesson, and Christ is where it leads."]'::jsonb, 'Daniel inspires us, but only Jesus is the High Priest who was tempted yet without sin (Hebrews 4:15). Daniel''s stand is a small picture that leads to Christ, not a way to save ourselves (Ephesians 2:8–9).'),
  (2, 0, 3, 'Correct! Daniel 2:38 uniquely anchors the head of gold to Babylon. Descent is contiguous and terminal; modern history exists in the divided feet of iron and clay.', '["Misconception: Prophetic metals do not cycle according to GDP or gold reserves; each metal designates a unique historical empire in continuous chronological descent.","Misconception: Rome is represented by the iron legs (Dan 2:40), not the head of gold; Daniel 2:38 explicitly identifies Nebuchadnezzar''s Babylon as the gold head.","Misconception: The king''s confession of God did not cancel the dream; the same chapter still names the kingdoms after Babylon and the kingdom God sets up (Daniel 2:39-40, 44).",""]'::jsonb, 'Daniel 2:38 anchors the head of gold uniquely to Nebuchadnezzar''s Babylon. The metals descend contiguously down to the feet of iron and clay; they never cycle or restart.'),
  (2, 1, 1, 'Correct! The stone strikes suddenly ''without hands'' (supernatural, divine) and destroys human empires, establishing God''s everlasting kingdom.', '["Misconception: International treaties confederate human governments; the prophetic stone pulverizes and replaces earthly kingdoms entirely.","","Misconception: The stone strikes the feet of iron and clay (the divided post-Roman era), not Babylon (the head of gold), which fell to Persian silver.","Misconception: Daniel 2:44 defines the stone as a literal, everlasting kingdom set up by the God of heaven that shall consume all previous kingdoms."]'::jsonb, 'Daniel 2:34–35, 44 states that the stone strikes ''in the days of these kings'' (the divided feet period) and became like the chaff. It is supernatural (''without hands'') and divine.'),
  (2, 2, 0, 'Correct! The metals descend once, in chronological order, and culminate in Christ''s everlasting Stone kingdom — never in a cyclical reset.', '["","Misconception: This inverted sequence violates Daniel 2:38 and the parallel animal visions of Daniel 7 and 8, which begin with Babylon and Persia.","Misconception: Daniel 2:39–40 explicitly states that ''after thee shall arise another kingdom inferior to thee, and another third kingdom... and the fourth kingdom.'' They are distinct empires.","Misconception: Daniel''s prophetic sequence is linear and chronological from 605 B.C. to the end of time, not a recurring cycle of social change."]'::jsonb, 'Daniel 2:38 names Babylon as the head. Daniel 8 names Media-Persia and Greece, and history supplies Rome; the feet remain divided until the Stone.'),
  (2, 3, 2, 'Correct! ''They shall not cleave'' locks the fragmentation of post-Roman Europe: Charlemagne, Charles V, Napoleon, and modern treaties fail to reconstitute Rome''s unity.', '["Misconception: Prophecy declares ''they shall not cleave one to another, even as iron is not mixed with clay''; all attempts to forge a unified universal European empire fail.","Misconception: The stone, not human ecclesiasticism, sets up God''s everlasting dominion.","","Misconception: Daniel 2:44 guarantees that in the days of these divided kings, the God of heaven will intervene and establish His indestructible kingdom."]'::jsonb, 'Iron mixed with clay means strength mixed with something that will not bond. In verse 43, ''mingle themselves with the seed of men'' points to marriage: ''seed of men'' is human offspring, and this reading takes it as marriage between ruling houses, made to join kingdoms together, and the agreements that sealed them. ''Cleave'' means hold together. The historicist reading takes divided Europe, from A.D. 476 to the Second Coming, as the feet. Later rulers have tried to put one empire back over Europe, and the mixture has never held.'),
  (2, 4, 3, 'Correct! ''Without hands'' designates divine, non-human origin. The strike is catastrophic and supernatural, establishing Christ''s eternal reign.', '["Misconception: Treaties confederate human kingdoms; the stone pulverizes and supplants them entirely at the end of the divided feet era.","Misconception: The stone strikes the feet of iron and clay (the divided post-Roman era), centuries after Persia and the second temple.","Misconception: Daniel 2:44 defines the stone as a literal divine kingdom set up by God that breaks and consumes all earthly powers.",""]'::jsonb, 'Without hands means divine origin. The strike is catastrophic, not evolutionary, and it lands in the days of the divided kings. Scripture calls Jesus the Stone, and his is the kingdom that never ends.'),
  (3, 0, 0, 'Correct! The second commandment (Exodus 20:4–5) forbids bowing before images; outward physical compliance cannot be justified by appealing to inward mental reservations.', '["","Misconception: Royal orders cannot override God''s law; Scripture nowhere excuses idolatry because a ruler commanded it.","Misconception: Romans 13 appoints rulers to keep public order, but Acts 5:29 and Daniel 3 show that when the state commands sin, God''s law comes first.","Misconception: The Ten Commandments still bind God''s people. Living in exile never excused them from obeying the first and second commandments."]'::jsonb, 'Daniel 3 draws a line between obeying the government and being forced to worship. The second commandment forbids the act of bowing before an image, whatever you privately mean by it.'),
  (3, 1, 2, 'Correct! In Daniel 2, Babylon was only the head of gold. Casting the whole colossus in gold defiantly proclaimed that Babylon would never yield to silver, brass, or iron.', '["Misconception: The Daniel 2 colossus consisted of four distinct metals and divided feet; casting an image entirely of gold openly contradicted God''s revelation.","Misconception: The all-gold composition was not a material shortage.","","Misconception: The event occurred in the 6th century B.C. Neo-Babylonian Empire, centuries before the rise of the Roman Empire."]'::jsonb, 'On this reading, by casting the whole image in gold (sixty cubits by six, Daniel 3:1), Nebuchadnezzar rejected the succession of Daniel 2 and showed that he meant Babylon''s gold never to give way to silver, bronze, or iron.'),
  (3, 2, 1, 'Correct! The fiery furnace becomes a sanctuary of divine presence; Christ stands with His faithful witnesses in the hour of trial and persecution.', '["Misconception: The astonished king personally witnessed four distinct men walking freely.","","Misconception: Daniel 3 records historical divine intervention; the pagan king himself confessed God sent His angel to deliver faithful servants (Dan 3:28).","Misconception: Scripture repeatedly reveals the Angel of the Lord encamping around those who fear Him and walking with His saints through tribulation."]'::jsonb, 'Daniel 3:25 is the king''s own astonished confession. This sitting reads it as Christ''s presence with the faithful in trial.'),
  (3, 3, 3, 'Correct! Civic peace and refused idolatry stand together: legitimate civil authority is respected, but state-enforced religious worship is steadfastly refused.', '["Misconception: The three Hebrews practiced non-violent civil disobedience; they submitted their bodies to the furnace rather than wage armed rebellion.","Misconception: Their refusal was categorical and uncompromising: ''be it known unto thee, O king, that we will not serve thy gods, nor worship the golden image.''","Misconception: They respectfully addressed the king as king, acknowledging his civil office while refusing to render him or his gods the worship owed only to God.",""]'::jsonb, 'Daniel 3 is not a call to overthrow the government. It holds the second commandment against a royal order that was dressed up as loyalty.'),
  (3, 4, 2, 'Correct! Christ is present in the fire (Daniel 3:25). The deliverance that remains for all the faithful is the resurrection (1 Corinthians 15). Atonement stays in Isaiah 53 and 2 Corinthians 5:21.', '["Misconception: Daniel 3 is rich with gospel typology; reducing it to human moralism strips the narrative of its Christological core and redemptive power.","Misconception: The furnace is not a substitute for the cross, and it is not a type of the cross. Presence is Daniel 3:25. Atonement is Isaiah 53 and 2 Corinthians 5:21.","","Misconception: The historical record was written for our admonition, assuring every faithful believer of Christ''s enduring presence and ultimate vindication."]'::jsonb, 'Daniel 3:25 is presence. 1 Corinthians 15:12–26 is the resurrection that remains when earthly flames are not quenched. Isaiah 53 and 2 Corinthians 5:21 carry the atonement in their own words.'),
  (4, 0, 0, 'Correct! Daniel 4:30–37 gives the sequence: the king boasts, the sentence falls, he eats grass as oxen, and his understanding returns when he lifts his eyes to heaven.', '["","Misconception: Daniel 4:31–33 records the sentence and the humiliation. The boast is not ignored, and the rule does not continue without interruption.","Misconception: The tree is the king himself, not Babylon alone: \"It is thou, O king\" (Daniel 4:22). And he was restored: \"I was established in my kingdom\" (Daniel 4:36).","Misconception: The seven times are the king''s own season (Daniel 4:32). Daniel 4:34–37 records his restoration, not a 2,520-year period."]'::jsonb, 'Daniel 4:30–37 gives the sequence: the king boasts, a sentence is pronounced, his understanding later returns, and he praises the Most High and acknowledges His everlasting dominion.'),
  (4, 1, 0, 'Correct! Daniel 4:27 exemplifies true prophetic ministry: calling the monarch to active repentance, justice, and mercy, granting a 12-month reprieve.', '["","Misconception: Daniel served faithfully as a high counselor without seeking civil insurrection or ecclesiastical takeover of secular governance.","Misconception: Prophetic warnings in Scripture are frequently conditional (cf. Jeremiah 18:7–8, Jonah 3:10); repentance brings divine mercy and delay.","Misconception: Daniel 4:27 counsels breaking off sins by righteousness and showing mercy to the poor."]'::jsonb, 'Daniel''s warning came with a way out. In Daniel 4:27 he urges the king to break off his sins by doing right and showing mercy to the poor. God''s warnings often leave room to repent. Twelve months passed (Daniel 4:29) before the sentence fell, which shows God''s patience.'),
  (4, 2, 3, 'Correct! Daniel 4:26 promises ''thy kingdom shall be sure unto thee, after that thou shalt have known that the heavens do rule.'' Mercy preserves the stump.', '["Misconception: Babylon remained the head of gold; the king was personally humbled for an appointed season, and he was not immediately removed from the prophetic map.","Misconception: The band of iron and brass marks mercy in the sentence (Daniel 4:15, 23). Daniel 4:26 says the kingdom shall be sure unto thee after the king knows that the heavens do rule — not a covenant-band the verse never names.","Misconception: Daniel 2 and Daniel 4 harmonize: the Most High rules in the kingdom of men, and the prophetic timeline proceeds without interruption.",""]'::jsonb, 'The stump is left so that the kingdom can be kept for him. Daniel 4:26 says, "Thy kingdom shall be sure unto thee, after that thou shalt have known that the heavens do rule."'),
  (4, 3, 2, 'Correct! The numbered season serves the confession: Heaven rules. When the humbled monarch lifts his eyes to heaven, rational understanding is restored.', '["Misconception: Daniel 4 is about this king''s own pride and God''s humbling of him, not a secret code about the Maccabean wars.","Misconception: Daniel 4 presents a real king with a real sentence and a real return to his throne (Daniel 4:28, 36).","","Misconception: The seven times are seven ordinary years in one king''s life. If they were 2,520 years, Nebuchadnezzar would still be eating grass; instead he came back to his throne (Daniel 4:36)."]'::jsonb, 'The refrain of Daniel 4 is that the Most High rules. The seven times are seven ordinary years, and their purpose is that the king learns this (Daniel 4:25). When he lifts his eyes, his understanding returns.'),
  (4, 4, 0, 'Correct! The true King descends in humble service; the proud monarch is degraded until he looks upward to acknowledge Heaven''s supreme rule.', '["","Misconception: Christ explicitly rejected worldly lordship and Satan''s offer of earthly kingdoms, declaring ''My kingdom is not of this world'' (John 18:36).","Misconception: Proverbs 16:18 and Daniel 4 connect pride with humiliation before God; Daniel 4:34–37 records the king''s acknowledgment of Heaven''s rule.","Misconception: Philippians 2 and Daniel 4 stand as stark contrasts: self-exaltation degrades, while Christ''s willing humility leads to everlasting glory."]'::jsonb, 'Daniel 4 and Philippians 2 are inverse portraits: self-exaltation degrades; the humble Son is exalted.'),
  (5, 0, 2, 'Correct! Belshazzar''s sin was conscious sacrilege: knowing Nebuchadnezzar''s humbling, he deliberately used Yahweh''s holy vessels to toast lifeless idols.', '["Misconception: Daniel''s inspired indictment focuses entirely on spiritual rebellion against the Lord of heaven, not Mesopotamian court etiquette.","Misconception: Judgment arrived not because of a priestly dispute, but because the king insulted the Creator in whose hand was his very breath.","","Misconception: The transgression was the intentional profanation of temple vessels dedicated to Yahweh''s sanctuary to glorify pagan gods of wood and stone."]'::jsonb, 'Daniel 5:22–23 records Daniel''s charge: Belshazzar knew how his grandfather was humbled, yet he lifted himself up against the Lord of heaven and brought the holy vessels into an idol feast.'),
  (5, 1, 3, 'Correct! Isaiah 45:1 named Cyrus and foretold the open two-leaved river gates; the writing on the plaster announced the exact night the empire was divided.', '["Misconception: Ancient warfare relied on conventional siegecraft. Cyrus diverted the Euphrates River, marching troops through the drained riverbed into the city.","Misconception: Greece was the third empire (bronze, 331 B.C.); in 539 B.C., Babylon fell to the Medes and Persians (the silver chest of Daniel 2).","Misconception: Archaeological discoveries (for example, an ancient Babylonian poem about Nabonidus that names Belshazzar as co-ruler) corroborate the authentic exilic setting of Daniel 5.",""]'::jsonb, 'God''s word announced both the moral judgment (MENE, TEKEL, PERES) and the way it would happen: Isaiah 44:27 says the deep would be dry, and Isaiah 45:1 names Cyrus and the two leaved gates.'),
  (5, 2, 1, 'Correct! The writing on the plaster is a divine courtroom verdict: God weighs kings and empires not by wealth, but by the righteous scale of Heaven.', '["Misconception: The vessels were sacred instruments of sanctuary worship; TEKEL constituted a forensic moral judgment against the king himself.","","Misconception: TEKEL does sound like shekel, a weight, but Daniel reads it as a verdict: \"Thou art weighed in the balances\" (Daniel 5:27). What is weighed is the king, not Babylon''s tax income.","Misconception: Daniel 5:27 explicitly charges Belshazzar with arrogant defiance and moral bankruptcy: ''thou art weighed... and art found wanting.''"]'::jsonb, 'MENE numbers, TEKEL weighs, PERES divides. The scale is God''s, and the verdict is: found wanting.'),
  (5, 3, 0, 'Correct! Knowing how Heaven humbled Nebuchadnezzar, Belshazzar chose deliberate sacrilege; light rejected brings swift judicial reckoning.', '["","Misconception: Daniel 5:22 explicitly refutes ignorance: ''thou his son, O Belshazzar, hast not humbled thine heart, though thou knewest all this.''","Misconception: The indictment places direct personal responsibility on Belshazzar for lifting himself up against the Lord of heaven.","Misconception: Profaning the consecrated vessels of Yahweh to toast pagan idols was premeditated rebellion, not an accidental ceremonial oversight."]'::jsonb, 'Belshazzar knew what God had done to his grandfather and still did not humble his heart (Daniel 5:22). Knowing God''s dealings and refusing them makes the sin worse, so judgment fell at once.'),
  (5, 4, 1, 'Correct! Christ is both the sovereign Judge to whom all judgment is committed and the sole Redeemer whose perfect righteousness covers our moral deficit.', '["Misconception: TEKEL exposes the total insufficiency of human works; human righteousness cannot balance God''s holy law without the righteousness of Christ (2 Corinthians 5:21).","","Misconception: Cyrus was a historical deliverer of captive Israel foretold by Isaiah, but he was merely a limited type pointing forward to the Messiah.","Misconception: Daniel 5 links the transfer of earthly empires directly to Heaven''s moral governance and the sanctuary audit culminating in Christ."]'::jsonb, 'Isaiah 44:28 calls Cyrus the Lord''s shepherd, and Isaiah 45:1 calls him his anointed, for a deliverance in history; the one who weighs souls is Christ.'),
  (6, 0, 3, 'Correct! Daniel knew the decree was signed and altered nothing. Conceding state jurisdiction over prayer to the Creator would constitute covenant betrayal.', '["Misconception: Daniel was completely non-violent; he submitted peacefully to arrest, declaring ''before thee, O king, have I done no hurt.'' (Dan 6:22).","Misconception: Daniel 6:10 explicitly begins: ''Now when Daniel knew that the writing was signed...'' His public obedience was deliberate and conscious.","Misconception: The decree was an unalterable imperial statute enforced across all 120 provinces, establishing an absolute ban on all petitions except to Darius.",""]'::jsonb, 'Daniel 6:10 says: ''Now when Daniel knew that the writing was signed, he went into his house; and his windows being open in his chamber toward Jerusalem, he kneeled upon his knees three times a day, and prayed, and gave thanks before his God, as he did aforetime.'' Praying in secret would have given the state a claim over worship that belongs to God alone.'),
  (6, 1, 2, 'Correct! Daniel 6 provides an unmistakable type of Christ''s resurrection: an innocent servant sealed under death''s stone, emerging triumphant at dawn.', '["Misconception: This is the skeptic''s attempt at a natural explanation. A person holds it because hungry lions would tear a man apart, so the keepers must have fed them just before Daniel went in. It does not fit the text. The same lions broke the conspirators'' bones before they reached the bottom the very next moment (Daniel 6:24), and Daniel says God sent his angel and shut the lions'' mouths (Daniel 6:22).","Misconception: Scripture nowhere promises exemption from persecution; Daniel was cast into the pit, and God delivered him (Daniel 6:22–23).","","Misconception: This is the historical critic''s claim, and its best case deserves a hearing. A person holds it because the chapter has the shape of a court tale, and because no outside record names Darius the Mede. The reply stands on three things. The chapter reads as report, not as fable: it names offices and numbers (120 satraps, three presidents), quotes a written decree, and seals the pit with named signets (Daniel 6:1-2, 8-9, 17). The rest of Daniel is read the same way here, as history with real kings and real empires. And the claim itself is a judgment about the whole book, not something Daniel 6 says about itself."]'::jsonb, 'This is a devotional comparison of two stories: an innocent man condemned through the weakness of rulers, a stone sealed with signets, and rescue at dawn. Matthew 28:1–6 teaches the empty tomb in its own words.'),
  (6, 2, 0, 'Correct! The irreversible legal seal sets the stage for the resurrection type: human law decrees death, but Heaven''s power triumphs over the sealed pit.', '["","Misconception: The satraps'' unalterable statute was a malicious conspiracy against prayer, not a superior ethical code to God''s holy law.","Misconception: The text emphasizes the finality of the closed legal trap so that God''s miraculous intervention alone could deliver the innocent servant.","Misconception: Darius was deeply grieved, labored till sundown to deliver Daniel, and spent the entire night fasting in genuine anguish (Dan 6:14, 18)."]'::jsonb, 'The unalterable law forces the king to send Daniel to the pit, and then to issue a better decree that honors the living God.'),
  (6, 3, 1, 'Correct! Solomon''s prayer (1 Kings 8) and Daniel''s open windows agree: exiles maintain faith by orienting toward the place of God''s covenant presence.', '["Misconception: Daniel''s practice was reverent prayer to the God of heaven, not military signaling or clandestine political rebellion.","","Misconception: Jerusalem remained the center of covenant hope and prophetic restoration, as Daniel''s earnest prayers in Daniel 9 further attest.","Misconception: Daniel prayed ''as he did aforetime'' (Dan 6:10); it was his regular lifelong habit of covenant devotion, not performative posturing."]'::jsonb, 'Solomon''s temple-dedication prayer (1 Kings 8) and Daniel''s windows agree: in exile, God''s people still turn toward the place he chose.'),
  (6, 4, 3, 'Correct! The unbreakable kingdom and the living God are proclaimed because the sealed pit could not hold the innocent servant—a vivid type of Christ''s triumph.', '["Misconception: An imperial royal decree acknowledging God''s power is not identical to personal spiritual regeneration of all citizens across the empire.","Misconception: Daniel''s deliverance does not replace the resurrection Matthew 28 records.","Misconception: The decree says real things about the living God whose kingdom shall not be destroyed, the same everlasting kingdom Daniel 2 promises. It is not an empty formality.",""]'::jsonb, 'Daniel 6:26 says God''s kingdom "shall not be destroyed." Hebrews 13:20 names the God of peace who brought again from the dead our Lord Jesus. Daniel 6 is the type, the earlier picture; the resurrection of Jesus Christ is the antitype, the real thing it points to.'),
  (7, 0, 0, 'Correct! Daniel 7:17, 23 and related biblical texts (Rev 17:15, Jer 49:36) define the symbols: beasts are kingdoms arising from warring human populations.', '["","Misconception: The beasts are prophetic symbols for real geopolitical world empires (Babylon, Medo-Persia, Greece, and Rome), not pagan mythological deities.","Misconception: Apocalyptic prophecy outlines successive world-ruling empires in chronological history, not psychological personality classifications.","Misconception: Apocalyptic prophecy utilizes symbolic zoological imagery to depict geopolitical powers, not literal biological monsters from the ocean."]'::jsonb, 'Daniel 7:17 says the four beasts are four kings. Only Daniel 7:23 calls the fourth beast a kingdom. Connected with Revelation 17:15 (waters = peoples) and Jeremiah 49:36–37 (winds = war), the symbols provide an objective historical vocabulary mirroring the four metals of Daniel 2.'),
  (7, 1, 3, 'Correct! Daniel 7:9–14 depicts a pre-advent investigative court in heaven: the Son of Man approaches the Father to receive vindication and the kingdom.', '["Misconception: Daniel 7:13 shows Christ moving TO the Ancient of Days in heaven (''they brought Him near before Him''), not descending visibly to earth.","Misconception: The scene occurs at the climax of history following the four predatory empires and the 1,260-year little horn reign, not at creation.","Misconception: The celestial court of ten thousand times ten thousand angels before the throne of God is a divine heavenly reality, not an earthly church council.",""]'::jsonb, 'Daniel 7:13 is explicit: the Son of Man comes with clouds of heaven and comes TO the Ancient of Days—a movement in heaven before the throne, not a descent to earth. The court sits to judge the horn and award the kingdom to the saints. Christ does return to earth visibly, and this course teaches it; the point here is only which scene Daniel 7:9–14 shows: the court in heaven, which comes before that return.'),
  (7, 2, 2, 'Correct! Using biblical reckoning (360-day prophetic year) and the year-day principle (Ezek 4:6, Num 14:34), the 1,260 days span 1,260 years from A.D. 538 to 1798.', '["Misconception: ''A time, times, and half a time'' describes a major historical epoch of institutional supremacy, not a brief literal weekend.","Misconception: Revelation 12:6, 14 and 13:5 confirm the exact duration as 42 prophetic months and 1,260 prophetic days, demanding historical measurement.","","Misconception: The biblical precedent established in Numbers 14:34 and Ezekiel 4:6 is strictly ''each day for a year'', not a century."]'::jsonb, 'The year-day measure from Sitting 0, tested on the seventy weeks in Sitting 9, gives the length of the horn''s war on the saints: 1,260 days read as 1,260 years. A short literal span in the second century B.C. fails the same measure, because Daniel 7 puts this horn on the fourth beast, after Greece, and because the same span appears in Revelation as forty-two months (Revelation 12:6, 14; 13:5).'),
  (7, 3, 1, 'Correct! Daniel 7 recapitulates Daniel 2 using living predatory symbols, adding moral texture and focusing on the little horn arising from Rome''s division.', '["Misconception: Daniel 7:17, 23 explicitly state: ''These great beasts, which are four, are four kings... the fourth beast shall be the fourth kingdom upon earth.''","","Misconception: The lion is first, corresponding to the golden head of Babylon; Daniel''s visions maintain consistent chronological sequence.","Misconception: Daniel''s visions build upon one another: Daniel 7 repeats and enlarges the four-kingdom outline established in Daniel 2."]'::jsonb, 'Two visions, one chain. Beasts add moral character and the horn; they do not restart the statue. Gold, silver, bronze, and iron match the lion, the bear, the leopard, and the fourth beast, and the divided feet match the ten horns and the little horn.'),
  (7, 4, 2, 'Correct! The Son of Man moves TO the Father in heaven to receive the everlasting kingdom and vindicate His saints prior to His visible return to earth.', '["Misconception: The setting is the supreme heavenly courtroom of verses 9–10, where celestial thrones are placed and books of record are examined.","Misconception: The multitude of ministering angels before the Ancient of Days is the sovereign heavenly court, not an earthly patristic council.","","Misconception: The clouds bring the Son of Man to the Ancient of Days. Matthew 24:30 and Revelation 1:7 are His visible coming to earth."]'::jsonb, 'In Matthew 26:64 Jesus takes up Daniel 7:13 and claims the throne and the clouds for himself. In Daniel the coming with clouds is toward the Ancient of Days, so the verse fits the court scene. His visible appearing on earth is spoken of elsewhere (Matthew 24:30; Revelation 1:7). First the court in heaven; then the appearing on earth.'),
  (8, 0, 1, 'Correct! Ereb boqer reflects the creation day formula; Gabriel''s declaration that the vision reaches to the ''time of the end'' disproves the 3-year Antiochus view.', '["Misconception: The Hebrew reads 2300 evening morning (unto evening-morning two thousand three hundred); there is no mention of months.","","Misconception: Judas Maccabeus was an authentic historical figure who cleansed the earthly altar in three years, 168–165 or 167–164 B.C., but this local event cannot exhaust a cosmic end-time vision.","Misconception: The second temple was restored by Zerubbabel in Ezra and later rededicated by the Maccabees; Daniel 8:14 focuses on the celestial sanctuary."]'::jsonb, 'Daniel 8:26 calls it ''the vision of the evening and the morning,'' using the Genesis 1 creation formula for full day units. Furthermore, the vision spans from Persia and Greece through the Roman little horn to the ''time of the end'' (Daniel 8:17). Daniel 8:19 names the time appointed.'),
  (8, 1, 2, 'Correct! Strong''s H6663 (nitsdaq) is forensic (justified, vindicated); it points to the cosmic Day of Atonement vindicating God''s sanctuary and people.', '["Misconception: nitsdaq: be justified, be vindicated.","Misconception: Daniel 8:14 announces the restoration and vindication of the sanctuary, not its permanent architectural demolition.","","Misconception: Hebrews 9–10 makes clear that animal sacrifices ceased at the cross; Daniel 8:14 centers on Christ''s high-priestly ministry in heaven."]'::jsonb, 'Nitsdaq comes from a Hebrew root used in courtroom settings (Deut 25:1, Job 4:17). The cleansing of the heavenly sanctuary is not the removal of physical dirt, but the vindication of God''s character and government in judgment.'),
  (8, 2, 3, 'Correct! Gabriel interprets the symbols within the chapter itself: Media-Persia is succeeded by Greece, Alexander falls, and four Hellenistic horns arise.', '["Misconception: Daniel 8:20–21 explicitly names the ram as Medo-Persia and the goat as Greece; Rome emerges later as the horn that waxes exceeding great.","Misconception: Gabriel explicitly decodes the animals as geopolitical empires: ''The ram which thou sawest having two horns are the kings of Media and Persia.''","Misconception: The notable horn on the Grecian goat is identified as Alexander the Great, whose empire fractured into four generals. The great horn that is between his eyes is the first king.",""]'::jsonb, 'Gabriel interprets the vision in the chapter itself. Historicism receives the names rather than inventing them.'),
  (8, 3, 0, 'Correct! The little horn waxes ''exceeding great'' (surpassing Persia and Greece), attacks Christ the Prince, and extends to the ''time of the end'' (Dan 8:17).', '["","Misconception: The horn waxes ''exceeding great'' beyond Greece, attacks Christ, and spans to the time of the end.","Misconception: The horn comes from one of the four winds, a point of the compass (Daniel 8:8–9), after the four horns have arisen. It is not the Persian ram, which Greece had already trampled.","Misconception: Horns in Daniel represent kings and ruling powers (Dan 8:21–22); this power attacks the sanctuary and truth itself."]'::jsonb, 'Antiochus is not the horizon. The angel ties the vision to the time of the end and to sanctuary truth.'),
  (8, 4, 2, 'Correct! The earthly tabernacle was a copy; the true heavenly sanctuary where Christ mediates is cleansed and vindicated at the close of the 2,300 prophetic days.', '["Misconception: Hebrews 8:1–2 and 9:11, 24 explicitly declare that Christ is a minister of the true tabernacle which the Lord pitched, and not man.","Misconception: The 164 B.C. Maccabean rededication of the earthly altar was a local shadow; Daniel 8:14 extends to the cosmic cleansing of the heavenly sanctuary.","","Misconception: Hebrews 10:1–14 explains that Christ''s once-for-all sacrifice permanently terminated the Levitical sacrificial system."]'::jsonb, 'The Day of Atonement pattern (Leviticus 16) meets Christ''s high-priestly work. The Maccabean rededication cannot exhaust a time-of-the-end vision.'),
  (9, 0, 2, 'Correct! Gabriel returns to explain ''the vision'' (the unexplained 2,300 days of Daniel 8:14, 27); chathak proves the 70 weeks are cut off from that longer span.', '["Misconception: Historicist exposition of Daniel 8 and 9 is rooted in the Hebrew text (chathak = cut off).","Misconception: Daniel 9:24–27 is an explicit messianic timeline concerning Jerusalem, the sanctuary, and Messiah the Prince, not Solomon''s palace.","","Misconception: Daniel received both revelations from Gabriel. Daniel 9:2 says he learned the seventy years from Jeremiah."]'::jsonb, 'Gabriel tells Daniel to consider ''the vision'' (Daniel 9:23), and the vision Daniel had not understood was the 2,300 days of Daniel 8:14 and 8:27, the only one left unexplained. The Hebrew verb chathak in 9:24 has ''cut'' as its root sense, and chapter 9 gives the weeks a starting date while chapter 8 gives the 2,300 days none, so this reading takes the 490 years to be the piece cut from the longer span. That link is this reading''s inference: the verse does not print the step.'),
  (9, 1, 0, 'Correct! Messiah is the antecedent: Christ confirmed the covenant and ended animal sacrifices by His sacrificial death in the midst of the 70th week (A.D. 31).', '["","Misconception: The word ''antichrist'' appears nowhere in Daniel; the passage centers upon ''Messiah the Prince'' who makes reconciliation for iniquity.","Misconception: Daniel 9:24–27 begins in 457 B.C. and reaches Christ''s ministry (A.D. 27–34), long after Nebuchadnezzar''s death.","Misconception: Under the biblical year-day scale, a prophetic week is seven literal years; inserting a 2,000-year gap severs the prophecy from Christ."]'::jsonb, 'In Daniel 9 the angel speaks of one person: ''Messiah the Prince'' in verse 25 and ''Messiah'' cut off in verse 26, so ''he'' in verse 27 is that same Messiah. The destroyers of verse 26 are called the people of the prince, not the prince. The covenant he confirms is God''s covenant with his people, the new covenant promised in Jeremiah 31:31–34 and brought by Christ in Hebrews 8:8–13, and he confirms it at the Last Supper in his blood (Matthew 26:28). The gap has to be read into the text, because no verse prints a pause between the sixty-ninth week and the seventieth.'),
  (9, 2, 1, 'Correct! The decree of Artaxerxes I in his 7th year (457 B.C., Ezra 7) restored the city, walls, and civil polity, fulfilling Daniel 9:25.', '["Misconception: Historical dates (such as 457 B.C.) are calculated chronological conclusions from biblical and historical synchronisms, not words printed in the verse.","","Misconception: Daniel 2 occurred decades earlier (the second year) and contained no decree to rebuild Jerusalem''s civic and judicial administration.","Misconception: Prophetic chronology is rigorous and verified at history''s checkpoints; the 457 B.C. anchor lands precisely on Messiah in A.D. 27."]'::jsonb, 'Daniel 9:25 asks for a command to restore and to build Jerusalem, the city and not the temple only. The Cyrus decree of Ezra 1 and the Darius decree of Ezra 6 gave orders about the temple, and the Nehemiah permit of 444 B.C. only allowed walls to be finished under a decree already given. Ezra 7 gives Ezra judges, laws, and punishments, which are the powers of a working city government, and the building that followed is what the officials complained about in Ezra 4:12. This reading dates that seventh year of Artaxerxes to 457 B.C. The date is a historical conclusion from the records, not a number the verse prints.'),
  (9, 3, 3, 'Correct! 483 years starting in the autumn of 457 B.C. reach the autumn of A.D. 27 (accounting for no year zero), when Jesus was baptized and began His ministry.', '["Misconception: Daniel 9 reaches ''unto Messiah the Prince''; applying the 69 weeks to modern geopolitical events robs the prophecy of Christ.","Misconception: the 483 years run from 457 B.C. to A.D. 27, so 164 B.C. is about 190 years too early to be the coming of Messiah the Prince.","Misconception: Prophetic weeks that reach ''unto Messiah the Prince'' are precisely measured time: 69 weeks = 483 prophetic days = 483 calendar years.",""]'::jsonb, 'Messiah in Hebrew and Christ in Greek both mean ''the Anointed One''. Sixty-nine weeks is 483 years, and 483 years from the autumn of 457 B.C. reach the autumn of A.D. 27, with one year added for the missing year zero. Luke 3:1 dates John''s ministry to the fifteenth year of Tiberius, which this reading places in A.D. 27, and Jesus is anointed by the Spirit at his baptism (Luke 3:21–22). Mark 1:15 does not name Daniel, so the link between that fulfilled time and the sixty-nine weeks is this reading''s inference.'),
  (9, 4, 1, 'Correct! In the midst of the 70th week (3.5 years after A.D. 27), Christ was crucified in Spring A.D. 31, ending the validity of animal sacrifices forever.', '["Misconception: In Daniel 9:26–27, Messiah is the antecedent who confirms the covenant; inserting a future tyrant robs Christ of His central prophecy.","","Misconception: Daniel 9 looks forward from exile to the future Messiah the Prince, not backward to the destruction of Jerusalem.","Misconception: some hold that the cut-off one is the high priest Onias III, killed in 171 B.C., because an anointed leader was indeed removed in that period; but Daniel 9:25 runs the weeks to Messiah the Prince, and that death neither confirmed the covenant of verse 27 nor ended the sacrifices."]'::jsonb, '''Cut off, but not for himself'' means a death that was not for his own sin, and Daniel 9:27 has the sacrifice and the oblation cease in the middle of the week. The last week of seven years opens at the baptism in A.D. 27, so its middle is three and a half years in, at the Passover of spring A.D. 31. Matthew 27:50–51 records the veil torn in two at the moment Jesus died, and this reading takes that tearing as the sign that the sacrifices had reached their end, not as an order from a ruler.'),
  (10, 0, 3, 'Correct! ''Stand up'' is Daniel''s royal verb for assuming kingly power. When Michael stands, high-priestly intercession closes, leading to the time of trouble.', '["Misconception: Daniel 12:1 is not Cyrus''s decree. Ezra 1:1 is Cyrus''s first year; 536 is the usual figure for the third year in Daniel 10:1. Daniel 12:1 stands at the culmination of the prophetic march at the end of human history.","Misconception: Augustus ruled at the rise of the Roman Empire; Daniel 12:1 occurs at the climax of history, followed by the bodily resurrection.","Misconception: Michael is ''the great prince which standeth for the children of thy people''—the divine Captain and Redeemer, not an angelic rebel.",""]'::jsonb, 'Daniel uses ''stand up'' for kings assuming power (Dan 11:2–4). Hebrews 7:25 is His intercession in this age, until Michael stands; Daniel 12:1 is that standing, when human probation closes. Then trouble, deliverance for those in the book, then resurrection (12:2).'),
  (10, 1, 1, 'Correct! Daniel 12:2 is the resurrection: many who sleep in the dust shall awake. Daniel 12:13 is rest and an allotted place at the end of the days, not a second verdict.', '["Misconception: Scripture teaches the unconscious sleep of death awaiting a literal resurrection, completely rejecting cyclical reincarnation.","","Misconception: Daniel 12:2 directly refutes annihilation of the righteous, declaring that those who sleep in the dust shall awake to everlasting life.","Misconception: Daniel was composed in Hebrew and Aramaic; Daniel 12 is authentic Hebrew Scripture. John 5:28–29 is a parallel, not a quotation of Daniel 12."]'::jsonb, 'Daniel 12:2 is the awakening of those who sleep in the dust of the earth: ''many of them that sleep in the dust of the earth shall awake.'' Daniel 12:13 tells Daniel that he will die and then stand again: ''thou shalt rest, and stand in thy lot at the end of the days.'' A promise to stand at the end of the days is a promise of resurrection, because it looks past the rest of the grave. So both verses answer the professor: the Old Testament does teach that the dead will rise. Daniel 12:13 is not a metaphor for the nation either, because it is spoken to one man about his own rest and his own standing.'),
  (10, 2, 0, 'Correct! Daniel 12:1–2 is sequential: Michael stands up (probation closes), trouble comes, the saints in the book are delivered, and the resurrection occurs.', '["","Misconception: Michael does not wait for the trouble to begin His intercession. He intercedes now (Hebrews 7:25) until He stands up (Daniel 12:1); then probation closes and the trouble follows.","Misconception: ''A time of trouble such as never was'' is the climactic historical crisis of earth''s final conflict, not merely a subjective mood.","Misconception: Verse 2 immediately follows with the glorious promise of bodily resurrection to everlasting life, not its cancellation."]'::jsonb, 'Daniel 12:1–2 is sequential: standing up (human probation closes), trouble, deliverance, resurrection.'),
  (10, 3, 2, 'Correct! Daniel 12:1 specifies: ''every one that shall be found written in the book.'' Covenant citizenship in Heaven decides eternal destiny.', '["Misconception: Worldly rulers and empires pass away; the register that matters is God''s heavenly book of life containing His faithful people.","Misconception: Romans 9:6–8 and Daniel 12 clarify that physical lineage does not guarantee salvation; the register records the faithful redeemed by grace.","","Misconception: Scripture presents the book as a real heavenly register of God''s covenant saints (Luke 10:20, Phil 4:3, Rev 20:12, 21:27)."]'::jsonb, 'Deliverance is personal and covenantal. The scroll ends with a book of names, not a new metal. The metals of Daniel 2 were kingdoms, and a kingdom cannot be written in a book. A name can. So the last chapter leaves empires behind and asks a personal question: is your name written there?'),
  (10, 4, 0, 'Correct! The last sitting commissions wise teachers: the prophecies unseal at the time of the end to anchor faith and turn many to righteousness.', '["","Misconception: The book of Daniel belongs to all believers; ''many shall run to and fro, and knowledge shall be increased'' (Dan 12:4).","Misconception: Daniel 12 is the capstone of the entire unbroken chain from chapter 1 onward; the whole scroll illuminates the end of time.","Misconception: Daniel 12:10 explicitly promises: ''none of the wicked shall understand; but the wise shall understand.'' Study is faith in action."]'::jsonb, 'The words are these. ''But thou, O Daniel, shut up the words, and seal the book, even to the time of the end: many shall run to and fro, and knowledge shall be increased'' (Daniel 12:4). And again: ''Go thy way, Daniel: for the words are closed up and sealed till the time of the end'' (Daniel 12:9). Then verse 10 says that ''none of the wicked shall understand; but the wise shall understand.'' Sealed until the time of the end is a promise of later light, not a ban on faith. Many shall run to and fro, and that running is a searching of the book. The wise is Daniel 12:10. So this charge does two things for the reader of the last sitting. It says the book was meant to be understood at the time of the end, which is where we stand; and it says the understanding is given to the wise, the ones made white and tried, not to the curious.')
on conflict (sitting, q_idx) do update
  set correct_idx = excluded.correct_idx,
      correct_note = excluded.correct_note,
      diagnostics = excluded.diagnostics,
      explanation = excluded.explanation;

create or replace function public.verify_quiz_answer(p_sitting int, p_q_idx int, p_chosen int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key public.exhibit_quiz_keys;
  v_correct boolean;
begin
  if p_chosen is null or p_chosen < 0 or p_chosen > 9
     or p_sitting is null or p_q_idx is null then
    return jsonb_build_object(
      'correct', false,
      'correct_idx', null,
      'note', '',
      'explanation', '',
      'diagnostic', '',
      'error', 'bad_input'
    );
  end if;
  perform public.exhibit_take_slot('quiz', 60, interval '1 minute');
  select * into v_key from public.exhibit_quiz_keys
    where sitting = p_sitting and q_idx = p_q_idx;
  if not found then
    return jsonb_build_object(
      'correct', false,
      'correct_idx', null,
      'note', '',
      'explanation', '',
      'diagnostic', '',
      'error', 'not_found'
    );
  end if;
  v_correct := v_key.correct_idx = p_chosen;
  if v_correct and auth.uid() is not null then
    insert into public.exhibit_quiz_passes (user_id, sitting, q_idx)
    values (auth.uid(), p_sitting, p_q_idx)
    on conflict do nothing;
  end if;
  return jsonb_build_object(
    'correct', v_correct,
    'correct_idx', case when v_correct then v_key.correct_idx end,
    'note', case when v_correct then v_key.correct_note else '' end,
    'explanation', case when v_correct then v_key.explanation else '' end,
    'diagnostic', case when not v_correct then coalesce(v_key.diagnostics ->> p_chosen, '') else '' end
  );
end;
$$;

revoke execute on function public.verify_quiz_answer(int, int, int) from anon, public;
grant execute on function public.verify_quiz_answer(int, int, int) to authenticated;

-- ============================================================================
-- 2. Trigger function search_path hygiene (Bug #43)
-- ============================================================================

create or replace function public.exhibit_reviews_force_pending()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if not public.is_review_moderator() then
    new.approved := false;
    new.approved_at := null;
    new.rejected := false;
  end if;
  return new;
end;
$$;

-- ============================================================================
-- 3. Authenticated edge rate/CSP reporting RPC (Bug #5)
--    Keeps the legacy rate_limited + edge-rate-limit clause in
--    exhibit_require_human_pass() until 030-drop-edge-rate-limit-bypass.sql runs.
-- ============================================================================

create or replace function public.exhibit_report_edge(
  p_page text,
  p_reason text,
  p_ms integer default null,
  p_key text default ''
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_page text := left(coalesce(p_page, ''), 60);
  v_reason text := left(coalesce(nullif(btrim(p_reason), ''), 'unknown'), 40);
  v_detail jsonb;
begin
  select key_hash into v_hash from public.exhibit_edge_keys where name = 'human_pass';
  if v_hash is null or p_key is null or encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_hash then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  if p_ms is not null and (p_ms < 0 or p_ms > 86400000) then
    raise exception 'invalid ms' using errcode = '22023';
  end if;

  v_detail := case
    when p_ms is not null then jsonb_build_object('reason', v_reason, 'ms', p_ms)
    else jsonb_build_object('reason', v_reason)
  end;

  perform set_config('exhibit.edge_report', '1', true);
  insert into public.exhibit_events (user_id, anon_id, session_id, event, page, detail)
  values (null, 'edge-rate-limit', '', 'rate_limited', v_page, v_detail);
  perform set_config('exhibit.edge_report', '', true);
end;
$$;

revoke all on function public.exhibit_report_edge(text, text, integer, text) from public, anon, authenticated;
grant execute on function public.exhibit_report_edge(text, text, integer, text) to anon;

create or replace function public.exhibit_require_human_pass()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is not null then
    return new;
  end if;

  if tg_table_name = 'exhibit_events' then
    if coalesce(current_setting('exhibit.edge_report', true), '') = '1' then
      return new;
    end if;
    if new.event = 'rate_limited' and new.anon_id = 'edge-rate-limit' then
      return new;
    end if;
  end if;

  if exists (
    select 1
    from public.exhibit_human_passes p
    where p.anon_id = new.anon_id
      and p.expires_at > now()
  ) then
    return new;
  end if;

  raise exception 'human_check';
end;
$$;

revoke all on function public.exhibit_require_human_pass() from public, anon, authenticated;

-- ============================================================================
-- 4. Missing foreign key index + RLS initplan / policy consolidation
-- ============================================================================

create index if not exists exhibit_notices_author_idx
  on public.exhibit_notices (author_id);

-- exhibit_reviews (consolidate SELECT and UPDATE policies; wrap auth.uid())
drop policy if exists read_own_reviews on public.exhibit_reviews;
drop policy if exists moderator_read_reviews on public.exhibit_reviews;
drop policy if exists read_reviews on public.exhibit_reviews;
create policy read_reviews
  on public.exhibit_reviews for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_review_moderator());

drop policy if exists insert_own_reviews on public.exhibit_reviews;
create policy insert_own_reviews
  on public.exhibit_reviews for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and approved = false
    and rejected = false
  );

drop policy if exists update_own_reviews on public.exhibit_reviews;
drop policy if exists moderator_update_reviews on public.exhibit_reviews;
drop policy if exists update_reviews on public.exhibit_reviews;
create policy update_reviews
  on public.exhibit_reviews for update
  to authenticated
  using ((select auth.uid()) = user_id or public.is_review_moderator())
  with check ((select auth.uid()) = user_id or public.is_review_moderator());

-- exhibit_progress (consolidate SELECT policy; wrap auth.uid())
drop policy if exists read_own_progress on public.exhibit_progress;
drop policy if exists moderator_read_progress on public.exhibit_progress;
drop policy if exists read_progress on public.exhibit_progress;
create policy read_progress
  on public.exhibit_progress for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_review_moderator());

drop policy if exists insert_own_progress on public.exhibit_progress;
create policy insert_own_progress
  on public.exhibit_progress for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists update_own_progress on public.exhibit_progress;
create policy update_own_progress
  on public.exhibit_progress for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- exhibit_study_data (consolidate SELECT policy; wrap auth.uid())
drop policy if exists read_own_study_data on public.exhibit_study_data;
drop policy if exists moderator_read_study_data on public.exhibit_study_data;
drop policy if exists read_study_data on public.exhibit_study_data;
create policy read_study_data
  on public.exhibit_study_data for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_review_moderator());

drop policy if exists insert_own_study_data on public.exhibit_study_data;
create policy insert_own_study_data
  on public.exhibit_study_data for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists update_own_study_data on public.exhibit_study_data;
create policy update_own_study_data
  on public.exhibit_study_data for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- exhibit_profiles (consolidate SELECT policy; wrap auth.uid())
drop policy if exists read_own_profile on public.exhibit_profiles;
drop policy if exists moderator_read_profiles on public.exhibit_profiles;
drop policy if exists read_profiles on public.exhibit_profiles;
create policy read_profiles
  on public.exhibit_profiles for select
  to authenticated
  using ((select auth.uid()) = user_id or public.is_review_moderator());

drop policy if exists insert_own_profile on public.exhibit_profiles;
create policy insert_own_profile
  on public.exhibit_profiles for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists update_own_profile on public.exhibit_profiles;
create policy update_own_profile
  on public.exhibit_profiles for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- exhibit_events (wrap auth.uid() in insert policy; keep moderator policy TO authenticated)
drop policy if exists insert_events on public.exhibit_events;
create policy insert_events
  on public.exhibit_events for insert
  to public
  with check (
    user_id is null
    or ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  );

-- exhibit_surveys (wrap auth.uid() in insert policy; keep moderator policy TO authenticated)
drop policy if exists insert_survey on public.exhibit_surveys;
create policy insert_survey
  on public.exhibit_surveys for insert
  to public
  with check (
    ((select auth.uid()) is null and user_id is null)
    or (select auth.uid()) = user_id
  );

-- exhibit_notices, exhibit_notice_receipts, exhibit_help_notes (wrap auth.uid())
drop policy if exists insert_notices on public.exhibit_notices;
create policy insert_notices
  on public.exhibit_notices for insert
  to authenticated
  with check (public.is_review_moderator() and author_id = (select auth.uid()));

drop policy if exists read_own_receipts on public.exhibit_notice_receipts;
create policy read_own_receipts
  on public.exhibit_notice_receipts for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists insert_help on public.exhibit_help_notes;
create policy insert_help
  on public.exhibit_help_notes for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- Tightened function execute grants (moderator helper is authenticated-only and
-- only referenced by TO authenticated RLS policies; trigger functions need no
-- caller EXECUTE privilege in PostgreSQL).
revoke all on function public.is_review_moderator() from public, anon;
grant execute on function public.is_review_moderator() to authenticated;
revoke all on function public.exhibit_reviews_force_pending() from public, anon, authenticated;
revoke all on function public.exhibit_reviews_rate_gate() from public, anon, authenticated;
revoke all on function public.exhibit_events_rate_gate() from public, anon, authenticated;
revoke all on function public.exhibit_surveys_rate_gate() from public, anon, authenticated;
revoke all on function public.exhibit_progress_rate_gate() from public, anon, authenticated;
revoke all on function public.exhibit_study_data_rate_gate() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
