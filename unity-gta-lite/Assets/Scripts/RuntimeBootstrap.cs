using UnityEngine;

namespace GtaLite
{
    public static class RuntimeBootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void Initialize()
        {
            if (Object.FindFirstObjectByType<GameBootstrap>() != null)
            {
                return;
            }

            var bootstrap = new GameObject("GameBootstrap");
            Object.DontDestroyOnLoad(bootstrap);
            bootstrap.AddComponent<GameBootstrap>();
        }
    }
}
