import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright";

const rootDir = process.cwd();
const distDir = path.join(rootDir, "dist");
const artifactsDir = path.join(rootDir, "playtest-artifacts");
const captureArtifacts = process.env.PLAYTEST_CAPTURE === "1";
const headed = process.env.PLAYTEST_HEADED === "1";
const simStep = 1 / 24;

async function ensureDist() {
  await fs.access(path.join(distDir, "index.html"));
}

async function serveDist(rootDir, listenPort = 0) {
  const mimeTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
  };

  const server = http.createServer(async (request, response) => {
    const requestUrl = new URL(request.url ?? "/", `http://127.0.0.1`);
    const pathname = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
    const filePath = path.join(rootDir, decodeURIComponent(pathname));

    try {
      const data = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      response.writeHead(200, { "Content-Type": mimeTypes[ext] ?? "application/octet-stream" });
      response.end(data);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", () => resolve());
  });

  return {
    server,
    port: server.address().port,
  };
}

async function waitForServer(targetUrl, timeoutMs = 15000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const response = await fetch(targetUrl, { method: "GET" });
      if (response.ok) {
        return;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${targetUrl}`);
}

function projectDelta(from, to, axis) {
  return (to.x - from.x) * axis.x + (to.z - from.z) * axis.z;
}

async function main() {
  await ensureDist();
  await fs.mkdir(artifactsDir, { recursive: true });

  const { server, port } = await serveDist(distDir);
  const url = `http://127.0.0.1:${port}/?autotest=1&render=0`;

  let browser;
  try {
    await waitForServer(url);

    browser = await chromium.launch({
      headless: !headed,
      args: ["--use-angle=swiftshader"],
      slowMo: headed ? 90 : 0,
    });

    const context = await browser.newContext({
      viewport: { width: 1600, height: 900 },
    });
    const page = await context.newPage();

    const consoleMessages = [];
    page.on("console", (message) => {
      consoleMessages.push(`${message.type()}: ${message.text()}`);
    });

    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => Boolean(window.__nightDriftPlaytest?.getState));
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.45, step), simStep);
    if (captureArtifacts) {
      await page.evaluate(() => window.__nightDriftPlaytest.renderNow());
      await page.screenshot({ path: path.join(artifactsDir, "01-boot.png"), timeout: 0 });
    }

    const bootState = await page.evaluate(() => window.__nightDriftPlaytest.getState());
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(1.1, step), simStep);
    const trafficMotionState = await page.evaluate(() => window.__nightDriftPlaytest.getState());
    const lookProbe = {
      x: bootState.camera.x + bootState.camera.forward.x * 25,
      y: bootState.camera.y + bootState.camera.forward.y * 25,
      z: bootState.camera.z + bootState.camera.forward.z * 25,
    };
    const beforeLookProjection = await page.evaluate((point) => window.__nightDriftPlaytest.projectPoint(point), lookProbe);

    await page.evaluate(() => {
      window.__nightDriftPlaytest.look(220, 0);
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.18, step), simStep);
    const lookRightState = await page.evaluate(() => window.__nightDriftPlaytest.getState());
    const afterLookProjection = await page.evaluate((point) => window.__nightDriftPlaytest.projectPoint(point), lookProbe);

    await page.evaluate(() => {
      window.__nightDriftPlaytest.keyDown("KeyD");
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.85, step), simStep);
    await page.evaluate(() => {
      window.__nightDriftPlaytest.keyUp("KeyD");
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.1, step), simStep);
    const walkRightState = await page.evaluate(() => window.__nightDriftPlaytest.getState());
    if (captureArtifacts) {
      await page.evaluate(() => window.__nightDriftPlaytest.renderNow());
      await page.screenshot({ path: path.join(artifactsDir, "02-on-foot.png"), timeout: 0 });
    }

    await page.evaluate(() => {
      window.__nightDriftPlaytest.moveNearGetawayCar();
      window.__nightDriftPlaytest.interact();
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.18, step), simStep);
    const enteredCarState = await page.evaluate(() => window.__nightDriftPlaytest.getState());

    await page.evaluate(() => {
      window.__nightDriftPlaytest.keyDown("KeyW");
      window.__nightDriftPlaytest.keyDown("KeyD");
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(1.05, step), simStep);
    await page.evaluate(() => {
      window.__nightDriftPlaytest.keyUp("KeyD");
      window.__nightDriftPlaytest.keyUp("KeyW");
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.12, step), simStep);
    const driveRightState = await page.evaluate(() => window.__nightDriftPlaytest.getState());
    if (captureArtifacts) {
      await page.evaluate(() => window.__nightDriftPlaytest.renderNow());
      await page.screenshot({ path: path.join(artifactsDir, "03-driving.png"), timeout: 0 });
    }

    await page.evaluate(() => {
      window.__nightDriftPlaytest.reset();
      window.__nightDriftPlaytest.moveNearGetawayCar();
      window.__nightDriftPlaytest.interact();
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.18, step), simStep);
    const enteredPocketState = await page.evaluate(() => window.__nightDriftPlaytest.getState());
    await page.evaluate(() => {
      window.__nightDriftPlaytest.keyDown("KeyW");
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(2.2, step), simStep);
    await page.evaluate(() => {
      window.__nightDriftPlaytest.keyUp("KeyW");
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.12, step), simStep);
    const escapePocketState = await page.evaluate(() => window.__nightDriftPlaytest.getState());

    await page.evaluate(() => {
      window.__nightDriftPlaytest.reset();
      window.__nightDriftPlaytest.moveNearTrafficCar(0);
      window.__nightDriftPlaytest.interact();
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(0.18, step), simStep);
    const enteredTrafficState = await page.evaluate(() => window.__nightDriftPlaytest.getState());

    await page.evaluate(() => {
      window.__nightDriftPlaytest.reset();
      window.__nightDriftPlaytest.moveNearGetawayCar();
      window.__nightDriftPlaytest.interact();
      window.__nightDriftPlaytest.positionDrivenCar(-46, -6, 0, 0);
      window.__nightDriftPlaytest.positionTrafficCar(0, -46, -26, 0, 14, 1);
    });
    await page.evaluate((step) => window.__nightDriftPlaytest.advance(1.4, step), simStep);
    const trafficAvoidanceState = await page.evaluate(() => window.__nightDriftPlaytest.getState());

    const walkRightDelta = projectDelta(bootState.player, walkRightState.player, bootState.camera.right);
    const driveRotationDelta = driveRightState.getawayCar.rotation - enteredCarState.getawayCar.rotation;
    const cameraYawDelta = lookRightState.camera.yaw - bootState.camera.yaw;
    const lookProbeScreenDelta = afterLookProjection.x - beforeLookProjection.x;
    const trafficMovementDelta =
      bootState.trafficSample.length > 0 && trafficMotionState.trafficSample.length > 0
        ? Math.hypot(
            trafficMotionState.trafficSample[0].x - bootState.trafficSample[0].x,
            trafficMotionState.trafficSample[0].z - bootState.trafficSample[0].z,
          )
        : 0;
    const trafficRideCameraDistance = Math.hypot(
      enteredTrafficState.camera.x - enteredTrafficState.player.x,
      enteredTrafficState.camera.z - enteredTrafficState.player.z,
    );
    const driveRightDistance = Math.hypot(
      driveRightState.getawayCar.x - enteredCarState.getawayCar.x,
      driveRightState.getawayCar.z - enteredCarState.getawayCar.z,
    );
    const getawayBoulevardProgress = Math.abs(escapePocketState.getawayCar.x - enteredPocketState.getawayCar.x);
    const trafficAvoidanceGap =
      trafficAvoidanceState.trafficSample.length > 0
        ? Math.hypot(
            trafficAvoidanceState.getawayCar.x - trafficAvoidanceState.trafficSample[0].x,
            trafficAvoidanceState.getawayCar.z - trafficAvoidanceState.trafficSample[0].z,
          )
        : 0;

    const summary = {
      url,
      checks: {
        mouseRightTurnsRight: lookProbeScreenDelta < -0.12,
        onFootDMovesRight: walkRightDelta > 0.5,
        canEnterCar: enteredCarState.mode === "driving",
        driveDSteersRight: driveRotationDelta < -0.05,
        drivingCameraAboveGround: driveRightState.camera.y > 2.5,
        drivingMovesCar: driveRightDistance > 2,
        getawayEscapesStartPocket:
          enteredPocketState.getawayCar.inStartPocket === true &&
          escapePocketState.getawayCar.inStartPocket === false &&
          escapePocketState.getawayCar.inNorthBoulevard === true &&
          escapePocketState.getawayCar.onRoad === true &&
          getawayBoulevardProgress > 10,
        trafficMoves: trafficMovementDelta > 1.2,
        trafficRideCameraNotTooClose: enteredTrafficState.mode === "driving" && trafficRideCameraDistance > 6.2,
        trafficAvoidsStoppedPlayerCar: trafficAvoidanceGap > 5.3,
      },
      measurements: {
        cameraYawDelta,
        lookProbeScreenDelta,
        walkRightDelta,
        driveRotationDelta,
        driveRightDistance,
        getawayBoulevardProgress,
        trafficMovementDelta,
        trafficRideCameraDistance,
        trafficAvoidanceGap,
      },
      states: {
        bootState,
        trafficMotionState,
        lookRightState,
        walkRightState,
        enteredCarState,
        driveRightState,
        enteredPocketState,
        escapePocketState,
        enteredTrafficState,
        trafficAvoidanceState,
      },
      projections: {
        beforeLookProjection,
        afterLookProjection,
      },
      consoleMessages,
    };

    await fs.writeFile(
      path.join(artifactsDir, "playtest-results.json"),
      `${JSON.stringify(summary, null, 2)}\n`,
      "utf8",
    );

    const failures = Object.entries(summary.checks).filter(([, passed]) => !passed);
    if (failures.length > 0) {
      throw new Error(`Playtest checks failed: ${failures.map(([name]) => name).join(", ")}`);
    }

    await context.close();
    await browser.close();
    browser = null;
  } finally {
    if (browser) {
      await browser.close();
    }
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
