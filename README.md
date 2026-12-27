# NoHurry

**Is that countdown real? Are 23 people really looking at this? NoHurry opens the page again as a new visitor, several times, and shows you what changed.**

![NoHurry checking a made-up shop: a countdown that restarts, a viewer count that follows the random generator, and one real deadline](docs/demo.gif)

*The shop in every picture here is made up and ships with this repository. Three of its four urgency lines are fake.*

Shop pages push you with "Sale ends in 14:59" and "23 people are viewing this right now". Some of those are real. Some are a few lines of script: a timer that starts at 15:00 for everybody, or a number picked at random. From one visit you cannot tell which.

A 2019 study of about 11,000 shopping sites found [140 sites with deceptive countdown timers](https://arxiv.org/abs/1907.07032).

NoHurry is a small Chrome extension, and a command for people who prefer a terminal. It does not guess from the wording. It runs an experiment and draws a card you can share.

![Proof card: visits with the same random numbers saw the same count, visits with other random numbers saw another](docs/card-viewers.png)

## Try it

Both need this folder on your computer: `git clone` it, or use **Code > Download ZIP**. There is nothing to build and there are no packages to install.

### In Chrome

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Open a product page, click the NoHurry icon and press **Start the check**. Chrome asks you to allow NoHurry on that one site.

A check takes 30 seconds to a minute. Each finding has buttons to save or copy its picture.

No shop at hand? Run `node demo/server.js` and open <http://localhost:8123>.

### In a terminal

You need Node 22.4 or newer and Chrome or Chromium.

```
node bin/nohurry.js demo                     # check the made-up shop
node bin/nohurry.js https://shop.example/mug # check a page
node bin/nohurry.js demo --cards cards       # also save the cards as PNG
```

`--json` prints everything, including each visit. The exit code is 1 when something was caught, so a shop can run it on its own pages. If Chrome is not found, set `CHROME_PATH`.

## How it works

Four new visitors open the page at the same moment, and four more arrive 20 seconds later. A new visitor has no cookies and no stored data for the site.

| On the page | What NoHurry compares | It did not hold up when |
|---|---|---|
| **Countdown** | The time left for early and late visitors | Late visitors get just as much time as early ones |
| **Count** (viewing, left in stock, in carts, sold) | The number each visitor sees | It follows the browser's random numbers |

The second test is the unusual one. NoHurry sets what `Math.random()` returns in each test visit. Two of the four visitors get random set A, two get random set B. A real count does not care. A made-up one shows the same number for the same set and a different number for the other, at the same moment. It has to do that in three separate rounds before NoHurry says so, which takes 12 to 20 visits.

There are three answers:

- **Did not hold up:** the page did something a shared deadline or a real count would not do.
- **Holds up:** every visitor got the same deadline, or the same number.
- **Could not tell:** anything else. This is a normal answer, and it is not an accusation.

A card states what the page did in those visits, with the times. It does not say why, or who decided it.

## How often is it right?

Measured on 25 made-up pages whose truth is known, four times each, with `node bench/run.js 4`:

| Pages | Result |
|---|---|
| 10 with made-up urgency that this method can prove | caught 40 of 40 |
| 11 honest pages, including a live count, a cart hold, a cached page and a shuffled product list | accused 0 of 44 |
| 4 with made-up urgency that this method cannot prove | caught 0 of 16, answered "could not tell" each time |

These pages were written for this test, by the same person as the tool. They show that the method works, not how often real shops do this. **NoHurry has not been measured on real shops.**

A real count that moves quickly could match the pattern by luck. In a simulation of a million checks for each of ten kinds of honest count, the worst kind was wrongly accused about once in 2,000 checks (`node bench/simulate.js` repeats it with fewer checks).

## What it cannot do

- **It misses some fakes.** Numbers made up on the shop's server, with `crypto` or from the clock, and timers without seconds, end as "could not tell".
- **"Holds up" is not a promise.** A shared deadline can still be followed by the same sale tomorrow. A steady "3 left" may be false.
- **A restarted timer can be a personal offer.** Some shops do give each new visitor their own 15 minutes. The card says that the timer restarted, not that the offer is false. Read it that way before you accuse anyone.
- **"Someone in the next town just bought this" is not judged.** A list of real orders shown in random order would look the same as an invented one.
- **English only** for now. The phrases are in [`extension/lib/patterns.js`](extension/lib/patterns.js), and more languages are welcome.
- It does not read frames from other sites inside the page. The extension does not reset IndexedDB, and cookies that other sites set are only removed in the test tabs.
- Some sites turn automated browsers away, which stops the command more often than the extension.
- It opens the page 8 to 20 times. That is little for a shop, but do not run it in a loop, and check that a site's terms allow automated visits.

## Privacy

The extension has no access to any site until you press Start. It then asks for that one site, and gives the access back after the check. Nothing is sent anywhere: no account, no analytics, no server. The test visits leave your own cookies and cart alone. Cards show the site's name and path, never the part of the address after `?`.

## Similar projects

Checked in December 2026 from their public pages.

- [trapradar](https://github.com/AndreaAcanfora/trapradar) and [honest-web](https://github.com/nika-jobava481/honest-web) (open source) remember a timer's deadline and compare it when you come back later.
- [dark-pattern-detector](https://github.com/cagataycode/dark-pattern-detector) (source is public) compares a page with itself after a reload.
- [Dark Radar](https://github.com/dakidarts/dark-radar) (open source) and most other extensions I read about look at the wording of the page.
- [Provedly](https://provedly.app/check) is the closest in method: a website, not open source, that loads a page again as a new visitor.

What I did not find elsewhere is an open tool that visits as several new visitors at once, tests a count by setting the random numbers and gives you a card with the evidence on it. If you know one, please open an issue.

## Development

```
npm test                 # 20 tests, about a minute, needs Chrome
node bench/run.js        # the 25 made-up pages, once
node bench/simulate.js   # the simulation
```

The tests load the real extension in a real Chrome. That needs [Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/) or Chromium, because regular Chrome no longer loads an extension from the command line. Set `CHROME_PATH` to it.

A new phrase needs one line in `patterns.js` and one in `test/patterns.test.js`. A wrong accusation is the most important kind of bug here: please report it with the text from **Copy text**.

## License

MIT
