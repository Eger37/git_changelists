import * as vscode from 'vscode';
import * as path from 'path';
import { ChangelistManager } from './changelistManager';
import { GitService } from './gitService';
import { Changelist, GitFileStatus } from './types';

export class ChangelistTreeItem extends vscode.TreeItem {
    constructor(
        public readonly changelist: Changelist,
        public readonly collapsibleState: vscode.TreeItemCollapsibleState,
        public readonly manager: ChangelistManager
    ) {
        super(changelist.name, collapsibleState);
        this.tooltip = `${changelist.name} (${changelist.files.length} files)`;
        this.description = `${changelist.files.length} files`;

        this.contextValue = changelist.id === manager.getDefaultChangelist().id ? 'defaultChangelist' : 'changelist';

        // Add icons
        this.iconPath = new vscode.ThemeIcon('folder');
    }
}

export class FileTreeItem extends vscode.TreeItem {
    constructor(
        public readonly filePath: string,
        public readonly changelist: Changelist,
        public readonly gitStatus?: GitFileStatus
    ) {
        super(path.basename(filePath), vscode.TreeItemCollapsibleState.None);

        this.resourceUri = vscode.Uri.file(filePath);
        this.tooltip = filePath;
        this.description = this.getStatusDescription();
        this.contextValue = 'changelistFile';

        // Set command to open file
        this.command = {
            command: 'vscode.open',
            title: 'Open File',
            arguments: [this.resourceUri]
        };

        // Set appropriate icon based on git status
        this.iconPath = this.getStatusIcon();
    }

    private getStatusDescription(): string {
        if (!this.gitStatus) {
            return '';
        }

        switch (this.gitStatus.status) {
            case '0': return ''; // Unmodified
            case '1': return 'M'; // Modified
            case '2': return 'A'; // Added
            case '3': return 'D'; // Deleted
            case '4': return 'R'; // Renamed
            case '5': return 'C'; // Copied
            case '6': return 'U'; // Untracked
            case '7': return 'I'; // Ignored
            default: return this.gitStatus.status;
        }
    }

    private getStatusIcon(): vscode.ThemeIcon {
        if (!this.gitStatus) {
            return new vscode.ThemeIcon('file');
        }

        switch (this.gitStatus.status) {
            case '1': return new vscode.ThemeIcon('file', new vscode.ThemeColor('gitDecoration.modifiedResourceForeground'));
            case '2': return new vscode.ThemeIcon('file', new vscode.ThemeColor('gitDecoration.addedResourceForeground'));
            case '3': return new vscode.ThemeIcon('file', new vscode.ThemeColor('gitDecoration.deletedResourceForeground'));
            case '4': return new vscode.ThemeIcon('file', new vscode.ThemeColor('gitDecoration.renamedResourceForeground'));
            case '6': return new vscode.ThemeIcon('file', new vscode.ThemeColor('gitDecoration.untrackedResourceForeground'));
            default: return new vscode.ThemeIcon('file');
        }
    }
}

export class ChangelistTreeProvider implements vscode.TreeDataProvider<ChangelistTreeItem | FileTreeItem> {
    private _onDidChangeTreeData: vscode.EventEmitter<ChangelistTreeItem | FileTreeItem | undefined | null | void> = new vscode.EventEmitter<ChangelistTreeItem | FileTreeItem | undefined | null | void>();
    readonly onDidChangeTreeData: vscode.Event<ChangelistTreeItem | FileTreeItem | undefined | null | void> = this._onDidChangeTreeData.event;

    constructor(
        private changelistManager: ChangelistManager,
        private gitService: GitService
    ) {
        // Listen for changelist changes
        this.changelistManager.onDidChangeChangelists(() => {
            this.refresh();
        });

        // Listen for git changes
        this.gitService.onDidChangeRepository(() => {
            this.refresh();
        });
    }

    refresh(): void {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element: ChangelistTreeItem | FileTreeItem): vscode.TreeItem {
        return element;
    }

    async getChildren(element?: ChangelistTreeItem | FileTreeItem): Promise<(ChangelistTreeItem | FileTreeItem)[]> {
        if (!element) {
            // Root level - return changelists
            return this.getChangelistItems();
        }

        if (element instanceof ChangelistTreeItem) {
            // Return files in this changelist
            return this.getFileItems(element.changelist);
        }

        return [];
    }

    private async getChangelistItems(): Promise<ChangelistTreeItem[]> {
        const changelists = this.changelistManager.getChangelists();

        return changelists.map(changelist => {
            const collapsibleState = changelist.files.length > 0
                ? vscode.TreeItemCollapsibleState.Expanded
                : vscode.TreeItemCollapsibleState.None;

            return new ChangelistTreeItem(changelist, collapsibleState, this.changelistManager);
        });
    }

    private async getFileItems(changelist: Changelist): Promise<FileTreeItem[]> {
        const gitChanges = await this.gitService.getWorkingTreeChanges();
        const gitChangesMap = new Map(gitChanges.map(change => [change.uri.fsPath, change]));

        return changelist.files
            .map(relativePath => {
                const absolutePath = this.changelistManager.getAbsolutePath(relativePath);
                const gitStatus = gitChangesMap.get(absolutePath);

                return new FileTreeItem(absolutePath, changelist, gitStatus);
            })
            .filter(item => {
                // Only show files that actually have changes in git
                return item.gitStatus !== undefined;
            });
    }
}