#include <iostream>
#include <string>

// Protocol-compatible stub. When built with JUCE_DIR this file is replaced by a
// JUCE AudioProcessorGraph host that instantiates VST3/AU plugins in isolated
// processes. The Node sidecar remains the development fallback.

int main() {
  std::string line;
  while (std::getline(std::cin, line)) {
    if (line.find("\"cmd\":\"hello\"") != std::string::npos ||
        line.find("\"cmd\":\"heartbeat\"") != std::string::npos) {
      std::cout << "{\"v\":1,\"id\":\"0\",\"ok\":true,\"hostKind\":\"juce\",\"nativeAudio\":false}\n";
    } else if (line.find("\"cmd\":\"shutdown\"") != std::string::npos) {
      std::cout << "{\"v\":1,\"id\":\"0\",\"ok\":true,\"hostKind\":\"juce\"}\n";
      break;
    } else {
      std::cout << "{\"v\":1,\"id\":\"0\",\"ok\":false,\"error\":\"Compile with JUCE_DIR for plugin audio\"}\n";
    }
    std::cout.flush();
  }
  return 0;
}
