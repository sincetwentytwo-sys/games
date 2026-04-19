using UnityEngine;

namespace GtaLite
{
    public class HudOverlay : MonoBehaviour
    {
        private MissionDirector mission;
        private PlayerCharacter player;
        private Texture2D solidTexture;
        private GUIStyle titleStyle;
        private GUIStyle bodyStyle;

        public void Initialize(MissionDirector missionDirector, PlayerCharacter playerCharacter)
        {
            mission = missionDirector;
            player = playerCharacter;
        }

        private void OnGUI()
        {
            if (mission == null || player == null)
            {
                return;
            }

            EnsureStyles();

            DrawPanel(new Rect(16f, 16f, 420f, 110f), new Color(0f, 0f, 0f, 0.58f));
            GUI.Label(new Rect(28f, 24f, 280f, 28f), "GTA-Lite: One Block Heist", titleStyle);
            GUI.Label(new Rect(28f, 56f, 390f, 48f), mission.ObjectiveText, bodyStyle);

            DrawPanel(new Rect(16f, Screen.height - 122f, 460f, 106f), new Color(0f, 0f, 0f, 0.55f));
            var controls = player.IsDriving
                ? "Drive: WASD   Brake: Space   Exit car: E   Camera: Mouse   Cursor: Tab"
                : "Move: WASD   Sprint: Left Shift   Jump: Space   Enter car: E   Camera: Mouse   Cursor: Tab";
            GUI.Label(new Rect(28f, Screen.height - 112f, 432f, 46f), controls, bodyStyle);

            if (mission.Stage == MissionDirector.MissionStage.DeliverVehicle || mission.Stage == MissionDirector.MissionStage.Busted)
            {
                DrawPanel(new Rect(Screen.width - 236f, 16f, 220f, 82f), new Color(0f, 0f, 0f, 0.58f));
                GUI.Label(new Rect(Screen.width - 220f, 26f, 180f, 22f), "Heat", titleStyle);
                DrawHeatBar(new Rect(Screen.width - 220f, 56f, 188f, 16f), mission.Heat / 100f);
            }

            if (mission.Stage == MissionDirector.MissionStage.Success || mission.Stage == MissionDirector.MissionStage.Busted)
            {
                DrawPanel(new Rect(Screen.width * 0.5f - 200f, Screen.height * 0.5f - 52f, 400f, 104f), new Color(0f, 0f, 0f, 0.66f));
                GUI.Label(new Rect(Screen.width * 0.5f - 160f, Screen.height * 0.5f - 24f, 320f, 28f), mission.Stage.ToString(), titleStyle);
                GUI.Label(new Rect(Screen.width * 0.5f - 176f, Screen.height * 0.5f + 10f, 352f, 24f), "Press R to restart the mission.", bodyStyle);
            }
        }

        private void DrawHeatBar(Rect rect, float normalized)
        {
            DrawPanel(rect, new Color(0.16f, 0.16f, 0.17f, 1f));
            GUI.color = Color.Lerp(new Color(0.22f, 0.84f, 0.41f), new Color(0.9f, 0.17f, 0.11f), normalized);
            GUI.DrawTexture(new Rect(rect.x + 2f, rect.y + 2f, (rect.width - 4f) * normalized, rect.height - 4f), solidTexture);
            GUI.color = Color.white;
        }

        private void DrawPanel(Rect rect, Color color)
        {
            GUI.color = color;
            GUI.DrawTexture(rect, solidTexture);
            GUI.color = Color.white;
        }

        private void EnsureStyles()
        {
            if (solidTexture == null)
            {
                solidTexture = new Texture2D(1, 1);
                solidTexture.SetPixel(0, 0, Color.white);
                solidTexture.Apply();
            }

            if (titleStyle == null)
            {
                titleStyle = new GUIStyle(GUI.skin.label)
                {
                    fontSize = 18,
                    fontStyle = FontStyle.Bold,
                    normal = { textColor = Color.white }
                };
            }

            if (bodyStyle == null)
            {
                bodyStyle = new GUIStyle(GUI.skin.label)
                {
                    fontSize = 13,
                    wordWrap = true,
                    normal = { textColor = new Color(0.92f, 0.93f, 0.95f) }
                };
            }
        }
    }
}
