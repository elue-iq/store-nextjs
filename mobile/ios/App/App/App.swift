import SwiftUI
import Capacitor

@main
struct CapacitorApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate

    var body: some Scene {
        WindowGroup {
            // The site full screen under the clock, with ÉLUE's native tab bar at the bottom
            // (CapacitorView.swift). The keyboard covers the tab bar instead of pushing it up.
            VStack(spacing: 0) {
                CapacitorView()
                    .ignoresSafeArea(edges: .top)
                ELUETabBar()
            }
            .background(Color(red: 245 / 255, green: 239 / 255, blue: 230 / 255).ignoresSafeArea())
            .ignoresSafeArea(.keyboard)
            .onOpenURL { url in
                SceneDelegateProxy.shared.handle(openURL: url)
            }
            .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
                SceneDelegateProxy.shared.handle(userActivity: activity)
            }
        }
    }
}
