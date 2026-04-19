using System.Collections.Generic;
using UnityEngine;

namespace GtaLite
{
    [RequireComponent(typeof(Rigidbody))]
    [RequireComponent(typeof(BoxCollider))]
    public class VehicleController : MonoBehaviour
    {
        private static readonly List<VehicleController> AllVehicles = new List<VehicleController>();

        [SerializeField] private float acceleration = 26f;
        [SerializeField] private float reverseAcceleration = 16f;
        [SerializeField] private float steeringStrength = 90f;
        [SerializeField] private float maxForwardSpeed = 28f;
        [SerializeField] private float maxReverseSpeed = 12f;
        [SerializeField] private float sideGrip = 10f;
        [SerializeField] private float brakeStrength = 13f;
        [SerializeField] private float downforce = 12f;

        private Rigidbody body;
        private Transform seatPoint;
        private Transform exitPoint;
        private Transform cameraAnchor;
        private Renderer[] renderers;
        private PlayerCharacter currentDriver;
        private bool controlsEnabled = true;
        private bool playerEntryAllowed = true;
        private Vector3 spawnPosition;
        private Quaternion spawnRotation;

        public static IReadOnlyList<VehicleController> Instances => AllVehicles;

        public Transform SeatPoint => seatPoint;
        public Transform CameraAnchor => cameraAnchor;
        public bool IsOccupiedByPlayer => currentDriver != null;
        public PlayerCharacter Driver => currentDriver;

        public void Configure(
            Rigidbody rigidbody,
            Transform seat,
            Transform exit,
            Transform cameraPoint,
            Vector3 startPosition,
            Quaternion startRotation,
            bool allowPlayerEntry)
        {
            body = rigidbody;
            seatPoint = seat;
            exitPoint = exit;
            cameraAnchor = cameraPoint;
            renderers = GetComponentsInChildren<Renderer>();
            spawnPosition = startPosition;
            spawnRotation = startRotation;
            playerEntryAllowed = allowPlayerEntry;
        }

        private void OnEnable()
        {
            if (!AllVehicles.Contains(this))
            {
                AllVehicles.Add(this);
            }
        }

        private void OnDisable()
        {
            AllVehicles.Remove(this);
        }

        private void Update()
        {
            if (!controlsEnabled || currentDriver == null)
            {
                return;
            }

            if (Input.GetKeyDown(KeyCode.E))
            {
                Exit();
            }
        }

        private void FixedUpdate()
        {
            if (!controlsEnabled)
            {
                return;
            }

            if (currentDriver != null)
            {
                DriveByInput();
            }
            else
            {
                body.AddForce(Vector3.down * downforce, ForceMode.Acceleration);
                ApplySideGrip();
            }
        }

        public void SetVehiclePalette(Color lowerBody, Color upperBody)
        {
            for (var i = 0; i < renderers.Length; i++)
            {
                if (renderers[i].name == "Body")
                {
                    renderers[i].sharedMaterial = RuntimeArt.CreateLitMaterial(lowerBody, 0.35f, 0.05f);
                }
                else if (renderers[i].name == "Roof")
                {
                    renderers[i].sharedMaterial = RuntimeArt.CreateLitMaterial(upperBody, 0.4f, 0f);
                }
            }
        }

        public bool CanEnter(PlayerCharacter player, float maxDistance)
        {
            return playerEntryAllowed && currentDriver == null && Vector3.Distance(player.transform.position, seatPoint.position) <= maxDistance;
        }

        public void Enter(PlayerCharacter player)
        {
            currentDriver = player;
            player.EnterVehicle(this);
        }

        public void Exit()
        {
            if (currentDriver == null)
            {
                return;
            }

            var exitPosition = exitPoint.position + Vector3.up * 0.75f;
            var facing = Quaternion.LookRotation(transform.right, Vector3.up);
            var driver = currentDriver;
            currentDriver = null;
            driver.ExitVehicle(exitPosition, facing);
        }

        public void ForceDriverExit(Vector3 worldPosition)
        {
            if (currentDriver == null)
            {
                return;
            }

            var driver = currentDriver;
            currentDriver = null;
            driver.ExitVehicle(worldPosition, Quaternion.LookRotation(Vector3.forward, Vector3.up));
        }

        public void SetControlEnabled(bool enabled)
        {
            controlsEnabled = enabled;
            if (!enabled)
            {
                body.velocity = Vector3.zero;
                body.angularVelocity = Vector3.zero;
            }
        }

        public void ResetVehicle()
        {
            if (currentDriver != null)
            {
                ForceDriverExit(spawnPosition + transform.right * 2f + Vector3.up * 0.5f);
            }

            transform.SetPositionAndRotation(spawnPosition, spawnRotation);
            body.velocity = Vector3.zero;
            body.angularVelocity = Vector3.zero;
        }

        private void DriveByInput()
        {
            var throttle = Input.GetAxisRaw("Vertical");
            var steer = Input.GetAxisRaw("Horizontal");
            var brake = Input.GetKey(KeyCode.Space);

            var forwardSpeed = Vector3.Dot(body.velocity, transform.forward);
            var accel = throttle >= 0f ? acceleration : reverseAcceleration;
            body.AddForce(transform.forward * throttle * accel, ForceMode.Acceleration);

            if (brake)
            {
                body.AddForce(-body.velocity * brakeStrength, ForceMode.Acceleration);
            }

            var steerFactor = Mathf.Clamp01(body.velocity.magnitude / 4f);
            body.MoveRotation(body.rotation * Quaternion.Euler(0f, steer * steeringStrength * steerFactor * Time.fixedDeltaTime, 0f));

            ApplySideGrip();
            body.AddForce(Vector3.down * downforce, ForceMode.Acceleration);

            var horizontalVelocity = Vector3.ProjectOnPlane(body.velocity, Vector3.up);
            var speedLimit = forwardSpeed >= 0f ? maxForwardSpeed : maxReverseSpeed;
            if (horizontalVelocity.magnitude > speedLimit)
            {
                var limited = horizontalVelocity.normalized * speedLimit;
                body.velocity = new Vector3(limited.x, body.velocity.y, limited.z);
            }
        }

        private void ApplySideGrip()
        {
            var lateral = Vector3.Dot(body.velocity, transform.right);
            body.AddForce(-transform.right * lateral * sideGrip, ForceMode.Acceleration);
        }
    }
}
