using UnityEngine;

namespace GtaLite
{
    public class GameBootstrap : MonoBehaviour
    {
        private bool booted;

        private void Awake()
        {
            var allBootstraps = FindObjectsByType<GameBootstrap>(FindObjectsSortMode.None);
            if (allBootstraps.Length > 1)
            {
                Destroy(gameObject);
                return;
            }

            DontDestroyOnLoad(gameObject);
        }

        private void Start()
        {
            if (booted)
            {
                return;
            }

            booted = true;
            Physics.gravity = new Vector3(0f, -30f, 0f);
            CreateLighting();
            CreateWorld();
        }

        private void CreateLighting()
        {
            RenderSettings.ambientMode = UnityEngine.Rendering.AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.58f, 0.62f, 0.7f);

            var lightObject = new GameObject("Sun");
            lightObject.transform.SetParent(transform, false);
            lightObject.transform.rotation = Quaternion.Euler(50f, -35f, 0f);

            var sun = lightObject.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.intensity = 1.15f;
            sun.color = new Color(1f, 0.96f, 0.9f);

            var fillObject = new GameObject("FillLight");
            fillObject.transform.SetParent(transform, false);
            fillObject.transform.position = new Vector3(0f, 18f, 0f);

            var fill = fillObject.AddComponent<Light>();
            fill.type = LightType.Point;
            fill.range = 140f;
            fill.intensity = 0.35f;
            fill.color = new Color(0.6f, 0.7f, 0.9f);
        }

        private void CreateWorld()
        {
            var worldRoot = new GameObject("WorldRoot");
            worldRoot.transform.SetParent(transform, false);

            var cityBuilder = worldRoot.AddComponent<CityBuilder>();
            cityBuilder.Build();

            var player = BuildPlayer(worldRoot.transform, new Vector3(-6f, 1.1f, -24f));
            var getawayCar = BuildVehicle(
                worldRoot.transform,
                "GetawayCar",
                new Vector3(12f, 1.15f, -8f),
                Quaternion.Euler(0f, 18f, 0f),
                new Color(1f, 0.54f, 0.17f),
                false,
                true);

            var policeA = BuildPolice(worldRoot.transform, "PoliceAlpha", new Vector3(32f, 1.15f, 32f));
            var policeB = BuildPolice(worldRoot.transform, "PoliceBravo", new Vector3(-34f, 1.15f, 28f));

            var deliveryZone = BuildDeliveryZone(worldRoot.transform, new Vector3(58f, 0.2f, 52f));

            var mission = worldRoot.AddComponent<MissionDirector>();
            mission.Initialize(player, getawayCar, deliveryZone, new[] { policeA, policeB });

            var cameraObject = new GameObject("Main Camera");
            cameraObject.transform.SetParent(worldRoot.transform, false);
            cameraObject.tag = "MainCamera";
            var camera = cameraObject.AddComponent<Camera>();
            camera.nearClipPlane = 0.1f;
            camera.farClipPlane = 500f;
            camera.fieldOfView = 70f;
            camera.clearFlags = CameraClearFlags.Skybox;
            var audioListener = cameraObject.AddComponent<AudioListener>();
            audioListener.enabled = true;

            var cameraRig = cameraObject.AddComponent<SimpleCameraRig>();
            cameraRig.Initialize(player);

            var hudObject = new GameObject("HUD");
            hudObject.transform.SetParent(worldRoot.transform, false);
            var hud = hudObject.AddComponent<HudOverlay>();
            hud.Initialize(mission, player);
        }

        private static PlayerCharacter BuildPlayer(Transform parent, Vector3 position)
        {
            var playerObject = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            playerObject.name = "Player";
            playerObject.transform.SetParent(parent, false);
            playerObject.transform.position = position;
            playerObject.transform.localScale = new Vector3(1f, 1.1f, 1f);

            var renderer = playerObject.GetComponent<Renderer>();
            renderer.sharedMaterial = RuntimeArt.CreateLitMaterial(new Color(0.14f, 0.19f, 0.27f), 0.18f, 0f);

            var rigidbody = playerObject.AddComponent<Rigidbody>();
            rigidbody.mass = 80f;
            rigidbody.drag = 0f;
            rigidbody.angularDrag = 10f;
            rigidbody.constraints = RigidbodyConstraints.FreezeRotationX | RigidbodyConstraints.FreezeRotationZ;

            var player = playerObject.AddComponent<PlayerCharacter>();
            player.Configure(position);
            return player;
        }

        private static VehicleController BuildVehicle(
            Transform parent,
            string objectName,
            Vector3 position,
            Quaternion rotation,
            Color bodyColor,
            bool policeStyle,
            bool playerEnterable)
        {
            var vehicleRoot = new GameObject(objectName);
            vehicleRoot.transform.SetParent(parent, false);
            vehicleRoot.transform.SetPositionAndRotation(position, rotation);

            var rigidbody = vehicleRoot.AddComponent<Rigidbody>();
            rigidbody.mass = 1200f;
            rigidbody.drag = 0.2f;
            rigidbody.angularDrag = 4f;
            rigidbody.centerOfMass = new Vector3(0f, -0.35f, 0.1f);

            var collider = vehicleRoot.AddComponent<BoxCollider>();
            collider.size = new Vector3(1.75f, 0.95f, 3.6f);

            var body = GameObject.CreatePrimitive(PrimitiveType.Cube);
            body.name = "Body";
            body.transform.SetParent(vehicleRoot.transform, false);
            body.transform.localPosition = new Vector3(0f, 0f, 0.1f);
            body.transform.localScale = new Vector3(1.7f, 0.8f, 3.4f);
            var bodyRenderer = body.GetComponent<Renderer>();
            bodyRenderer.sharedMaterial = RuntimeArt.CreateLitMaterial(bodyColor, 0.35f, 0.05f);
            Destroy(body.GetComponent<BoxCollider>());

            var roof = GameObject.CreatePrimitive(PrimitiveType.Cube);
            roof.name = "Roof";
            roof.transform.SetParent(vehicleRoot.transform, false);
            roof.transform.localPosition = new Vector3(0f, 0.55f, 0f);
            roof.transform.localScale = new Vector3(1.35f, 0.55f, 1.7f);
            var roofRenderer = roof.GetComponent<Renderer>();
            roofRenderer.sharedMaterial = RuntimeArt.CreateLitMaterial(bodyColor * 0.92f, 0.45f, 0.05f);
            Destroy(roof.GetComponent<BoxCollider>());

            for (var i = 0; i < 4; i++)
            {
                var wheel = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                wheel.name = "Wheel" + i;
                wheel.transform.SetParent(vehicleRoot.transform, false);
                wheel.transform.localScale = new Vector3(0.32f, 0.12f, 0.32f);
                wheel.transform.localRotation = Quaternion.Euler(90f, 0f, 0f);

                var side = i % 2 == 0 ? -0.9f : 0.9f;
                var front = i < 2 ? 1.15f : -1.15f;
                wheel.transform.localPosition = new Vector3(side, -0.45f, front);
                wheel.GetComponent<Renderer>().sharedMaterial = RuntimeArt.CreateLitMaterial(Color.black, 0.05f, 0f);
                Destroy(wheel.GetComponent<Collider>());
            }

            if (policeStyle)
            {
                var bar = GameObject.CreatePrimitive(PrimitiveType.Cube);
                bar.name = "LightBar";
                bar.transform.SetParent(vehicleRoot.transform, false);
                bar.transform.localPosition = new Vector3(0f, 0.95f, 0f);
                bar.transform.localScale = new Vector3(0.75f, 0.12f, 0.28f);
                bar.GetComponent<Renderer>().sharedMaterial = RuntimeArt.CreateLitMaterial(new Color(0.83f, 0.89f, 0.95f), 0.7f, 0f);
                Destroy(bar.GetComponent<BoxCollider>());
            }

            var seatPoint = new GameObject("SeatPoint").transform;
            seatPoint.SetParent(vehicleRoot.transform, false);
            seatPoint.localPosition = new Vector3(0f, 0.1f, 0.15f);

            var exitPoint = new GameObject("ExitPoint").transform;
            exitPoint.SetParent(vehicleRoot.transform, false);
            exitPoint.localPosition = new Vector3(-2f, 0f, 0f);

            var cameraPoint = new GameObject("CameraPoint").transform;
            cameraPoint.SetParent(vehicleRoot.transform, false);
            cameraPoint.localPosition = new Vector3(0f, 1.7f, -0.4f);

            var controller = vehicleRoot.AddComponent<VehicleController>();
            controller.Configure(rigidbody, seatPoint, exitPoint, cameraPoint, position, rotation, playerEnterable);
            return controller;
        }

        private static PoliceChaser BuildPolice(Transform parent, string objectName, Vector3 position)
        {
            var controller = BuildVehicle(
                parent,
                objectName,
                position,
                Quaternion.Euler(0f, 180f, 0f),
                new Color(0.1f, 0.12f, 0.15f),
                true,
                false);

            controller.SetVehiclePalette(new Color(0.12f, 0.15f, 0.2f), new Color(0.95f, 0.96f, 0.97f));

            var police = controller.gameObject.AddComponent<PoliceChaser>();
            police.Configure(controller.GetComponent<Rigidbody>(), position, Quaternion.Euler(0f, 180f, 0f));
            return police;
        }

        private static DeliveryZone BuildDeliveryZone(Transform parent, Vector3 position)
        {
            var zoneObject = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            zoneObject.name = "DeliveryZone";
            zoneObject.transform.SetParent(parent, false);
            zoneObject.transform.position = position;
            zoneObject.transform.localScale = new Vector3(5f, 0.08f, 5f);
            zoneObject.GetComponent<Renderer>().sharedMaterial = RuntimeArt.CreateLitMaterial(new Color(0.13f, 0.66f, 0.24f), 0.45f, 0f);

            var trigger = zoneObject.AddComponent<DeliveryZone>();
            var collider = zoneObject.GetComponent<Collider>();
            collider.isTrigger = true;
            zoneObject.SetActive(false);
            return trigger;
        }
    }
}
