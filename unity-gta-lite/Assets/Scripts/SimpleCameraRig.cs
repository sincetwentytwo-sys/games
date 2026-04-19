using UnityEngine;

namespace GtaLite
{
    public class SimpleCameraRig : MonoBehaviour
    {
        [SerializeField] private float distance = 7f;
        [SerializeField] private float height = 2.2f;
        [SerializeField] private float mouseSensitivity = 3.5f;
        [SerializeField] private float minPitch = 8f;
        [SerializeField] private float maxPitch = 52f;

        private PlayerCharacter player;
        private float yaw;
        private float pitch = 22f;

        public void Initialize(PlayerCharacter targetPlayer)
        {
            player = targetPlayer;
            yaw = targetPlayer.transform.eulerAngles.y;
            Cursor.lockState = CursorLockMode.Locked;
            Cursor.visible = false;
        }

        private void LateUpdate()
        {
            if (player == null)
            {
                return;
            }

            if (Cursor.lockState == CursorLockMode.Locked)
            {
                yaw += Input.GetAxis("Mouse X") * mouseSensitivity;
                pitch -= Input.GetAxis("Mouse Y") * mouseSensitivity;
                pitch = Mathf.Clamp(pitch, minPitch, maxPitch);
            }

            var target = player.ViewTarget;
            var focus = target.position + Vector3.up * (player.IsDriving ? 0.4f : height);
            var rotation = Quaternion.Euler(pitch, yaw, 0f);
            var desiredPosition = focus - rotation * Vector3.forward * distance;

            if (Physics.Linecast(focus, desiredPosition, out var hit, ~0, QueryTriggerInteraction.Ignore))
            {
                desiredPosition = hit.point + hit.normal * 0.3f;
            }

            transform.position = Vector3.Lerp(transform.position, desiredPosition, 12f * Time.deltaTime);
            transform.rotation = rotation;
        }
    }
}
