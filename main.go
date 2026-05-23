package main

import (
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"

	"anvil/backend/ipc"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	api := ipc.New()

	err := wails.Run(&options.App{
		Title:  "Anvil",
		Width:  1280,
		Height: 800,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 11, G: 15, B: 23, A: 1},
		DragAndDrop: &options.DragAndDrop{
			EnableFileDrop:     true,
			DisableWebViewDrop: true,
			CSSDropProperty:    "--wails-drop-target",
			CSSDropValue:       "drop",
		},
		OnStartup:  api.Startup,
		OnShutdown: api.Shutdown,
		Bind: []interface{}{
			api,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
